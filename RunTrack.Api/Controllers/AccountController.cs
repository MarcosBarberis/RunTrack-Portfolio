using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using RunTrack.Api.Auth;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Services;
using RunTrack.Api.Services.Accounts;
using RunTrack.Api.Services.Accounts.Passkeys;
using RunTrack.Api.Services.Email;

namespace RunTrack.Api.Controllers
{
    /// <summary>"Mi cuenta": correo, Google, Face ID / huella y (solo el coach) contraseña.</summary>
    [ApiController]
    [Route("api/account")]
    [Authorize]
    public class AccountController : ControllerBase
    {
        private readonly RunTrackDbContext _db;
        private readonly AccountResolver _resolver;
        private readonly AuthCodeService _codes;
        private readonly IEmailSender _email;
        private readonly IGoogleTokenValidator _google;
        private readonly AccountOptions _options;
        private readonly PasskeyService _passkeys;
        private readonly JwtService _jwt;
        private readonly TimeProvider _time;

        public AccountController(
            RunTrackDbContext db,
            AccountResolver resolver,
            AuthCodeService codes,
            IEmailSender email,
            IGoogleTokenValidator google,
            IOptions<AccountOptions> options,
            PasskeyService passkeys,
            JwtService jwt,
            TimeProvider time)
        {
            _db = db;
            _resolver = resolver;
            _codes = codes;
            _email = email;
            _google = google;
            _options = options.Value;
            _passkeys = passkeys;
            _jwt = jwt;
            _time = time;
        }

        public record EmailRequest(string Email);
        public record VerifyEmailRequest(string Email, string Code);
        public record PasswordRequest(string? CurrentPassword, string NewPassword);
        public record GoogleLinkRequest(string Credential);
        public record PasskeyRegisterRequest(PasskeyRegistrationCredential Credential, string? Name);

        /// <summary>Vista común de una cuenta de runner o coach.</summary>
        private sealed class Account
        {
            public Runner? Runner { get; init; }
            public Coach? Coach { get; init; }
            public int? RunnerId => Runner?.Id;
            public int? CoachId => Coach?.Id;
            public string Name => Runner?.FullName ?? Coach?.FullName ?? "";

            public string? Email { get => Runner?.Email ?? Coach?.Email; set { if (Runner != null) Runner.Email = value; else Coach!.Email = value; } }
            public DateTime? EmailVerifiedAtUtc { get => Runner?.EmailVerifiedAtUtc ?? Coach?.EmailVerifiedAtUtc; set { if (Runner != null) Runner.EmailVerifiedAtUtc = value; else Coach!.EmailVerifiedAtUtc = value; } }
            public string? PasswordHash { get => Runner?.PasswordHash ?? Coach?.PasswordHash; set { if (Runner != null) Runner.PasswordHash = value; else Coach!.PasswordHash = value; } }
            public string? GoogleSubject { get => Runner?.GoogleSubject ?? Coach?.GoogleSubject; set { if (Runner != null) Runner.GoogleSubject = value; else Coach!.GoogleSubject = value; } }
        }

        private async Task<Account?> CurrentAsync()
        {
            if (User.IsRunner())
            {
                var runner = await _resolver.GetRunnerAsync(User);
                return runner is null ? null : new Account { Runner = runner };
            }
            var coach = await _resolver.GetCoachAsync(User);
            return coach is null ? null : new Account { Coach = coach };
        }

        /// <summary>
        /// Estado de la cuenta. <paramref name="token"/> trae el token completo cuando un runner
        /// que había entrado con DNI termina de vincular Google.
        /// </summary>
        private object View(Account a, string? token = null)
        {
            var mustLinkGoogle = a.Runner is not null && _google.IsEnabled && string.IsNullOrEmpty(a.GoogleSubject);
            return new
            {
                role = a.Runner is not null ? "Runner" : "Coach",
                name = a.Name,
                email = a.EmailVerifiedAtUtc != null ? a.Email : null,
                emailVerified = a.EmailVerifiedAtUtc != null,
                hasPassword = !string.IsNullOrEmpty(a.PasswordHash),
                googleLinked = !string.IsNullOrEmpty(a.GoogleSubject),
                googleEnabled = _google.IsEnabled,
                dniOnlyLoginUntil = (string?)null,
                mustLinkGoogle,
                mustCompleteAccount = mustLinkGoogle,
                passkeysEnabled = _passkeys.IsEnabled,
                minPasswordLength = _options.MinPasswordLength,
                token,
            };
        }

        [HttpGet("me")]
        public async Task<IActionResult> Me()
        {
            var a = await CurrentAsync();
            return a is null ? Unauthorized() : Ok(View(a));
        }

        /// <summary>Envía un código al correo indicado para confirmarlo.</summary>
        [HttpPost("email")]
        [EnableRateLimiting(AuthRateLimit.PolicyName)]
        public async Task<IActionResult> StartEmail([FromBody] EmailRequest req)
        {
            var a = await CurrentAsync();
            if (a is null) return Unauthorized();

            var email = EmailAddress.Normalize(req?.Email);
            if (email is null) return BadRequest("Ingresá un correo válido.");
            if (await _resolver.EmailInUseAsync(email, a.RunnerId, a.CoachId))
                return Conflict("Ese correo ya está registrado en otra cuenta.");
            if (await _codes.SentInLastHourAsync(email) >= AuthCodeService.MaxCodesPerHour)
                return StatusCode(StatusCodes.Status429TooManyRequests, "Pediste demasiados códigos. Probá de nuevo en una hora.");

            var code = await _codes.CreateAsync(AuthCodePurpose.VerifyEmail, email, a.RunnerId, a.CoachId);
            try
            {
                await _email.SendAsync(EmailTemplates.VerificationCode(email, a.Name, code, _codes.ValidityMinutes));
            }
            catch (Exception ex)
            {
                HttpContext.RequestServices.GetRequiredService<ILogger<AccountController>>()
                    .LogError(ex, "No se pudo enviar el código de verificación a {Email}", email);
                return StatusCode(StatusCodes.Status502BadGateway,
                    "No pudimos enviar el correo en este momento. Probá de nuevo en unos minutos.");
            }

            return Ok(new { sentTo = email, validMinutes = _codes.ValidityMinutes });
        }

        /// <summary>Confirma el correo con el código recibido.</summary>
        [HttpPost("email/verify")]
        [EnableRateLimiting(AuthRateLimit.PolicyName)]
        public async Task<IActionResult> VerifyEmail([FromBody] VerifyEmailRequest req)
        {
            var a = await CurrentAsync();
            if (a is null) return Unauthorized();

            var email = EmailAddress.Normalize(req?.Email);
            if (email is null) return BadRequest("Ingresá un correo válido.");

            var (result, code) = await _codes.ConsumeAsync(AuthCodePurpose.VerifyEmail, email, req?.Code);
            if (result != CodeCheck.Valid || code is null || code.RunnerId != a.RunnerId || code.CoachId != a.CoachId)
                return BadRequest(AuthCodeService.Message(result == CodeCheck.Valid ? CodeCheck.Invalid : result));

            if (await _resolver.EmailInUseAsync(email, a.RunnerId, a.CoachId))
                return Conflict("Ese correo ya está registrado en otra cuenta.");

            a.Email = email;
            a.EmailVerifiedAtUtc = _time.GetUtcNow().UtcDateTime;
            await _db.SaveChangesAsync();
            return Ok(View(a));
        }

        /// <summary>Crea o cambia la contraseña. Si ya tenía una, pide la actual.</summary>
        [HttpPut("password")]
        [EnableRateLimiting(AuthRateLimit.PolicyName)]
        public async Task<IActionResult> SetPassword([FromBody] PasswordRequest req)
        {
            var a = await CurrentAsync();
            if (a is null) return Unauthorized();
            if (a.Runner is not null)
                return BadRequest("Los runners entran con Google o con Face ID / huella: no hace falta una contraseña.");

            if (!string.IsNullOrEmpty(a.PasswordHash) &&
                !BCrypt.Net.BCrypt.Verify(req?.CurrentPassword ?? "", a.PasswordHash))
                return BadRequest("La contraseña actual no es correcta.");

            var problem = PasswordRules.Validate(req?.NewPassword, _options.MinPasswordLength, a.Runner?.Dni, a.Email);
            if (problem is not null) return BadRequest(problem);

            a.PasswordHash = BCrypt.Net.BCrypt.HashPassword(req!.NewPassword);
            await _db.SaveChangesAsync();
            return Ok(View(a));
        }

        /// <summary>Vincula una cuenta de Google. Si la cuenta no tenía correo, usa el de Google (ya verificado).</summary>
        [HttpPost("google")]
        public async Task<IActionResult> LinkGoogle([FromBody] GoogleLinkRequest req)
        {
            var a = await CurrentAsync();
            if (a is null) return Unauthorized();
            if (!_google.IsEnabled) return StatusCode(StatusCodes.Status503ServiceUnavailable, "El ingreso con Google no está habilitado.");

            var identity = await _google.ValidateAsync(req?.Credential);
            if (identity is null) return BadRequest("No pudimos validar tu cuenta de Google.");
            if (await _resolver.GoogleInUseAsync(identity.Subject, a.RunnerId, a.CoachId))
                return Conflict("Esa cuenta de Google ya está vinculada a otro usuario. Elegí otra cuenta o pedile a tu coach que la revise.");

            a.GoogleSubject = identity.Subject;
            if (a.EmailVerifiedAtUtc == null && identity.EmailVerified && identity.Email.Length > 0 &&
                !await _resolver.EmailInUseAsync(identity.Email, a.RunnerId, a.CoachId))
            {
                a.Email = identity.Email;
                a.EmailVerifiedAtUtc = _time.GetUtcNow().UtcDateTime;
            }

            await _db.SaveChangesAsync();

            // Quien entró con DNI solo para vincular recibe ahora su token completo.
            var token = a.Runner is not null && User.IsLinkOnly() ? _jwt.GenerateRunnerToken(a.Runner.Id) : null;
            return Ok(View(a, token));
        }

        [HttpDelete("google")]
        public async Task<IActionResult> UnlinkGoogle()
        {
            var a = await CurrentAsync();
            if (a is null) return Unauthorized();
            if (a.Runner is not null)
                return BadRequest("Necesitás Google para entrar a la app. Si querés usar otra cuenta, vinculala y reemplaza a la actual.");
            if (string.IsNullOrEmpty(a.PasswordHash))
                return BadRequest("Creá una contraseña antes de desvincular Google, así no perdés el acceso.");

            a.GoogleSubject = null;
            await _db.SaveChangesAsync();
            return Ok(View(a));
        }

        // ------------------------------------------------------------------ Face ID / huella

        private static PasskeyOwner Owner(Account a) => a.Runner is not null
            ? new PasskeyOwner(a.Runner.Id, null, a.EmailVerifiedAtUtc != null ? a.Email! : a.Runner.FullName, a.Runner.FullName)
            : new PasskeyOwner(null, a.Coach!.Id, a.EmailVerifiedAtUtc != null ? a.Email! : a.Coach.FullName, a.Coach.FullName);

        private static object PasskeyView(Domain.Entities.Passkey p) =>
            new { p.Id, p.Name, p.CreatedAtUtc, p.LastUsedAtUtc };

        /// <summary>Dispositivos con Face ID / huella activados.</summary>
        [HttpGet("passkeys")]
        public async Task<IActionResult> Passkeys()
        {
            var a = await CurrentAsync();
            if (a is null) return Unauthorized();
            return Ok((await _passkeys.ListAsync(Owner(a))).Select(PasskeyView));
        }

        [HttpPost("passkeys/options")]
        public async Task<IActionResult> PasskeyOptions()
        {
            var a = await CurrentAsync();
            if (a is null) return Unauthorized();
            if (!_passkeys.IsEnabled)
                return StatusCode(StatusCodes.Status503ServiceUnavailable, "El ingreso con Face ID o huella no está habilitado.");
            return Ok(await _passkeys.RegistrationOptionsAsync(Owner(a)));
        }

        /// <summary>Activa Face ID / huella en este dispositivo.</summary>
        [HttpPost("passkeys")]
        [EnableRateLimiting(AuthRateLimit.PolicyName)]
        public async Task<IActionResult> AddPasskey([FromBody] PasskeyRegisterRequest req)
        {
            var a = await CurrentAsync();
            if (a is null) return Unauthorized();
            if (!_passkeys.IsEnabled)
                return StatusCode(StatusCodes.Status503ServiceUnavailable, "El ingreso con Face ID o huella no está habilitado.");
            try
            {
                var passkey = await _passkeys.RegisterAsync(Owner(a), req?.Credential, req?.Name);
                return Ok(PasskeyView(passkey));
            }
            catch (WebAuthn.WebAuthnException ex)
            {
                return BadRequest(ex.Message);
            }
        }

        [HttpDelete("passkeys/{id:int}")]
        public async Task<IActionResult> RemovePasskey(int id)
        {
            var a = await CurrentAsync();
            if (a is null) return Unauthorized();
            var passkey = (await _passkeys.ListAsync(Owner(a))).FirstOrDefault(p => p.Id == id);
            if (passkey is null) return NotFound();
            _db.Passkeys.Remove(passkey);
            await _db.SaveChangesAsync();
            return NoContent();
        }
    }
}
