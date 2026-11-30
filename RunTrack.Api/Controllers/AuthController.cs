using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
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
    [ApiController]
    [Route("api/auth")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthRateLimit.PolicyName)]
    public class AuthController : ControllerBase
    {
        private const string InvalidCredentials = "Correo/DNI o contraseña incorrectos.";
        private const string InactiveRunner = "Runner fuera de actividad, contactarse con su profesor para más info.";

        private readonly CoachAuthOptions _coachAuth;
        private readonly ApiKeyOptions _legacy;
        private readonly AccountOptions _accounts;
        private readonly JwtService _jwt;
        private readonly RunTrackDbContext _db;
        private readonly AccountResolver _resolver;
        private readonly AuthCodeService _codes;
        private readonly IEmailSender _email;
        private readonly IGoogleTokenValidator _google;
        private readonly PasskeyService _passkeys;
        private readonly TimeProvider _time;

        public AuthController(
            IOptions<CoachAuthOptions> coachAuth,
            IOptions<ApiKeyOptions> legacy,
            IOptions<AccountOptions> accounts,
            JwtService jwt,
            RunTrackDbContext db,
            AccountResolver resolver,
            AuthCodeService codes,
            IEmailSender email,
            IGoogleTokenValidator google,
            PasskeyService passkeys,
            TimeProvider time)
        {
            _coachAuth = coachAuth.Value;
            _legacy = legacy.Value;
            _accounts = accounts.Value;
            _jwt = jwt;
            _db = db;
            _resolver = resolver;
            _codes = codes;
            _email = email;
            _google = google;
            _passkeys = passkeys;
            _time = time;
        }

        public record CoachLoginRequest(string Username, string Password);
        public record RunnerLoginRequest(string Dni);
        public record LoginRequest(string Identifier, string Password);
        public record GoogleLoginRequest(string Credential);
        public record ForgotPasswordRequest(string Email);
        public record ResetPasswordRequest(string Email, string Code, string NewPassword);
        public record PasskeyLoginRequest(string RequestId, PasskeyAssertionCredential Credential);

        private const string GoogleRequiredMessage = "Tu cuenta ya está vinculada a Google. Entrá con el botón de Google.";

        private DateTime UtcNow => _time.GetUtcNow().UtcDateTime;

        private ObjectResult Error(int status, string code, string message) =>
            StatusCode(status, new { code, message });

        private IActionResult JwtNotConfigured() =>
            Error(StatusCodes.Status503ServiceUnavailable, "AUTH_NOT_CONFIGURED",
                "La autenticación con token no está configurada en el servidor.");

        // ------------------------------------------------------------------ coach

        /// <summary>
        /// Login del coach con el usuario configurado (CoachAuth) o su correo, y contraseña.
        /// Durante la transición también devuelve la llave anterior en "apiKey".
        /// </summary>
        [HttpPost("coach-login")]
        public async Task<IActionResult> CoachLogin([FromBody] CoachLoginRequest req)
        {
            var coach = await AuthenticateCoachAsync(req?.Username, req?.Password ?? "");
            if (coach is null) return Unauthorized("Usuario o contraseña incorrectos.");

            var token = _jwt.IsConfigured ? _jwt.GenerateCoachToken(coach.Id) : null;
            var apiKey = _legacy.LegacyApiKeysEnabled ? _legacy.CoachKey : null;
            if (token is null && apiKey is null)
                return Problem("La autenticación no está configurada en el servidor.", statusCode: StatusCodes.Status503ServiceUnavailable);

            await TouchAsync(coach);
            return Ok(new { token, role = "Coach", apiKey });
        }

        /// <summary>
        /// Valida al coach. Si ya creó su propia contraseña, solo vale esa; si no, la de CoachAuth.
        /// </summary>
        private async Task<Coach?> AuthenticateCoachAsync(string? identifier, string password)
        {
            var id = (identifier ?? "").Trim();
            if (id.Length == 0 || password.Length == 0) return null;

            Coach? coach = null;
            var email = EmailAddress.Normalize(id);
            if (email is not null)
                coach = await _db.Coaches.FirstOrDefaultAsync(c => c.Email == email && c.EmailVerifiedAtUtc != null && c.IsActive);
            else if (string.Equals(id, _coachAuth.Username, StringComparison.Ordinal))
                coach = await _resolver.EnsureLegacyCoachAsync(id);
            else
                coach = await _db.Coaches.FirstOrDefaultAsync(c => c.LegacyUsername == id && c.IsActive);

            if (coach is null) return null;

            if (!string.IsNullOrEmpty(coach.PasswordHash))
                return BCrypt.Net.BCrypt.Verify(password, coach.PasswordHash) ? coach : null;

            var legacyHash = string.Equals(coach.LegacyUsername, _coachAuth.Username, StringComparison.Ordinal)
                ? _coachAuth.PasswordHash
                : null;
            return !string.IsNullOrEmpty(legacyHash) && BCrypt.Net.BCrypt.Verify(password, legacyHash) ? coach : null;
        }

        // ------------------------------------------------------------------ runner por DNI

        /// <summary>
        /// Ingreso con DNI, solo para quien todavía no vinculó Google: devuelve un token que
        /// únicamente sirve para vincularlo. Si ya tenía contraseña, se la pide (login).
        /// Si Google no está configurado en el servidor, se mantiene el esquema anterior.
        /// </summary>
        [HttpPost("runner-login")]
        public async Task<IActionResult> RunnerLogin([FromBody] RunnerLoginRequest req)
        {
            if (!_jwt.IsConfigured) return JwtNotConfigured();

            var dni = new string((req?.Dni ?? "").Where(char.IsDigit).ToArray());
            if (dni.Length is < 7 or > 9)
                return BadRequest("DNI inválido.");

            var runner = await _db.Runners.FirstOrDefaultAsync(r => r.Dni == dni);
            if (runner is null)
                return Unauthorized("No encontramos un runner con ese DNI.");
            if (!runner.IsActive)
                return StatusCode(StatusCodes.Status403Forbidden, InactiveRunner);

            if (_google.IsEnabled)
            {
                if (!string.IsNullOrEmpty(runner.GoogleSubject))
                    return Error(StatusCodes.Status403Forbidden, "GOOGLE_REQUIRED", GoogleRequiredMessage);
                if (!string.IsNullOrEmpty(runner.PasswordHash))
                    return Error(StatusCodes.Status403Forbidden, "PASSWORD_REQUIRED",
                        "Ingresá también tu contraseña para vincular tu cuenta de Google.");
            }
            else if (!_accounts.IsDniOnlyLoginOpen(UtcNow) &&
                     (!string.IsNullOrEmpty(runner.PasswordHash) || !string.IsNullOrEmpty(runner.GoogleSubject)))
            {
                return Error(StatusCodes.Status403Forbidden, "PASSWORD_REQUIRED",
                    "Ya tenés una cuenta: ingresá con tu contraseña.");
            }

            return await RunnerSessionAsync(runner);
        }

        // ------------------------------------------------------------------ correo/DNI + contraseña

        /// <summary>Login con correo (o DNI / usuario del coach) y contraseña, para coach y runners.</summary>
        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] LoginRequest req)
        {
            if (!_jwt.IsConfigured) return JwtNotConfigured();

            var identifier = (req?.Identifier ?? "").Trim();
            var password = req?.Password ?? "";
            if (identifier.Length == 0 || password.Length == 0)
                return Unauthorized(InvalidCredentials);

            var coach = await AuthenticateCoachAsync(identifier, password);
            if (coach is not null)
            {
                await TouchAsync(coach);
                return Ok(new { token = _jwt.GenerateCoachToken(coach.Id), role = "Coach" });
            }

            var email = EmailAddress.Normalize(identifier);
            var dni = new string(identifier.Where(char.IsDigit).ToArray());
            Runner? runner = email is not null
                ? await _db.Runners.FirstOrDefaultAsync(r => r.Email == email && r.EmailVerifiedAtUtc != null)
                : dni.Length is >= 7 and <= 9 && dni.Length == identifier.Length
                    ? await _db.Runners.FirstOrDefaultAsync(r => r.Dni == dni)
                    : null;

            if (runner is null || string.IsNullOrEmpty(runner.PasswordHash) ||
                !BCrypt.Net.BCrypt.Verify(password, runner.PasswordHash))
                return Unauthorized(InvalidCredentials);

            if (!runner.IsActive)
                return StatusCode(StatusCodes.Status403Forbidden, InactiveRunner);

            // Con Google vinculado, la contraseña ya no sirve para entrar.
            if (_google.IsEnabled && !string.IsNullOrEmpty(runner.GoogleSubject))
                return Error(StatusCodes.Status403Forbidden, "GOOGLE_REQUIRED", GoogleRequiredMessage);

            return await RunnerSessionAsync(runner);
        }

        // ------------------------------------------------------------------ Google

        /// <summary>
        /// Login con Google. La cuenta tiene que estar vinculada, o tener verificado
        /// el mismo correo (en ese caso se vincula automáticamente).
        /// </summary>
        [HttpPost("google")]
        public async Task<IActionResult> Google([FromBody] GoogleLoginRequest req)
        {
            if (!_jwt.IsConfigured) return JwtNotConfigured();
            if (!_google.IsEnabled)
                return Error(StatusCodes.Status503ServiceUnavailable, "GOOGLE_DISABLED", "El ingreso con Google no está habilitado.");

            var identity = await _google.ValidateAsync(req?.Credential);
            if (identity is null)
                return Error(StatusCodes.Status401Unauthorized, "GOOGLE_INVALID", "No pudimos validar tu cuenta de Google.");

            var coach = await _db.Coaches.FirstOrDefaultAsync(c => c.GoogleSubject == identity.Subject && c.IsActive);
            var runner = coach is null
                ? await _db.Runners.FirstOrDefaultAsync(r => r.GoogleSubject == identity.Subject)
                : null;

            if (coach is null && runner is null && identity.EmailVerified && identity.Email.Length > 0)
            {
                coach = await _db.Coaches.FirstOrDefaultAsync(c => c.Email == identity.Email && c.EmailVerifiedAtUtc != null && c.IsActive);
                if (coach is not null) coach.GoogleSubject = identity.Subject;
                else
                {
                    runner = await _db.Runners.FirstOrDefaultAsync(r => r.Email == identity.Email && r.EmailVerifiedAtUtc != null);
                    if (runner is not null) runner.GoogleSubject = identity.Subject;
                }
            }

            if (coach is not null)
            {
                await TouchAsync(coach);
                return Ok(new { token = _jwt.GenerateCoachToken(coach.Id), role = "Coach" });
            }

            if (runner is null)
                return Error(StatusCodes.Status404NotFound, "GOOGLE_NOT_LINKED",
                    "Esta cuenta de Google no está vinculada a ningún runner. Si es tu primera vez, tocá \"Todavía no vinculé mi Google\".");

            if (!runner.IsActive)
                return StatusCode(StatusCodes.Status403Forbidden, InactiveRunner);

            return await RunnerSessionAsync(runner);
        }

        // ------------------------------------------------------------------ Face ID / huella

        /// <summary>Desafío para ingresar con Face ID / huella (el dispositivo elige la cuenta).</summary>
        [HttpPost("passkey/options")]
        public IActionResult PasskeyOptions()
        {
            if (!_jwt.IsConfigured) return JwtNotConfigured();
            if (!_passkeys.IsEnabled)
                return Error(StatusCodes.Status503ServiceUnavailable, "PASSKEY_DISABLED", "El ingreso con Face ID o huella no está habilitado.");

            var (requestId, options) = _passkeys.LoginOptions();
            return Ok(new { requestId, options });
        }

        /// <summary>Ingreso con Face ID / huella en un dispositivo activado desde "Mi cuenta".</summary>
        [HttpPost("passkey")]
        public async Task<IActionResult> PasskeyLogin([FromBody] PasskeyLoginRequest req)
        {
            if (!_jwt.IsConfigured) return JwtNotConfigured();
            if (!_passkeys.IsEnabled)
                return Error(StatusCodes.Status503ServiceUnavailable, "PASSKEY_DISABLED", "El ingreso con Face ID o huella no está habilitado.");

            Passkey passkey;
            try
            {
                passkey = await _passkeys.LoginAsync(req?.RequestId, req?.Credential);
            }
            catch (WebAuthn.WebAuthnException ex)
            {
                return Error(StatusCodes.Status401Unauthorized, "PASSKEY_INVALID", ex.Message);
            }

            if (passkey.CoachId is int coachId)
            {
                var coach = await _db.Coaches.FirstOrDefaultAsync(c => c.Id == coachId && c.IsActive);
                if (coach is null)
                    return Error(StatusCodes.Status401Unauthorized, "PASSKEY_INVALID", "Esta cuenta ya no está activa.");
                await TouchAsync(coach);
                return Ok(new { token = _jwt.GenerateCoachToken(coach.Id), role = "Coach" });
            }

            var runner = await _db.Runners.FirstOrDefaultAsync(r => r.Id == passkey.RunnerId);
            if (runner is null)
                return Error(StatusCodes.Status401Unauthorized, "PASSKEY_INVALID", "Esta cuenta ya no existe.");
            if (!runner.IsActive)
                return StatusCode(StatusCodes.Status403Forbidden, InactiveRunner);

            return await RunnerSessionAsync(runner);
        }

        // ------------------------------------------------------------------ recuperar contraseña

        /// <summary>Envía un código para cambiar la contraseña. Siempre responde 200 para no revelar qué correos existen.</summary>
        [HttpPost("password/forgot")]
        public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest req)
        {
            var email = EmailAddress.Normalize(req?.Email);
            if (email is null) return BadRequest("Ingresá un correo válido.");

            var coach = await _db.Coaches.FirstOrDefaultAsync(c => c.Email == email && c.EmailVerifiedAtUtc != null && c.IsActive);
            var runner = coach is null
                ? await _db.Runners.FirstOrDefaultAsync(r => r.Email == email && r.EmailVerifiedAtUtc != null && r.IsActive)
                : null;

            if ((coach is not null || runner is not null) &&
                await _codes.SentInLastHourAsync(email) < AuthCodeService.MaxCodesPerHour)
            {
                var code = await _codes.CreateAsync(AuthCodePurpose.ResetPassword, email, runner?.Id, coach?.Id);
                try
                {
                    await _email.SendAsync(EmailTemplates.PasswordResetCode(email, runner?.FullName ?? coach?.FullName, code, _codes.ValidityMinutes));
                }
                catch (Exception ex)
                {
                    HttpContext.RequestServices.GetRequiredService<ILogger<AuthController>>()
                        .LogError(ex, "No se pudo enviar el código para cambiar la contraseña a {Email}", email);
                    return StatusCode(StatusCodes.Status502BadGateway,
                        "No pudimos enviar el correo en este momento. Probá de nuevo en unos minutos.");
                }
            }

            return Ok(new { ok = true });
        }

        [HttpPost("password/reset")]
        public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest req)
        {
            var email = EmailAddress.Normalize(req?.Email);
            if (email is null) return BadRequest("Ingresá un correo válido.");

            // Primero las reglas que no dependen de la cuenta, para no gastar el código por un error de tipeo.
            var problem = PasswordRules.Validate(req?.NewPassword, _accounts.MinPasswordLength, email);
            if (problem is not null) return BadRequest(problem);

            var runnerDni = await _db.Runners
                .Where(r => r.Email == email && r.EmailVerifiedAtUtc != null)
                .Select(r => r.Dni)
                .FirstOrDefaultAsync();
            problem = PasswordRules.Validate(req!.NewPassword, _accounts.MinPasswordLength, email, runnerDni);
            if (problem is not null) return BadRequest(problem);

            var (result, code) = await _codes.ConsumeAsync(AuthCodePurpose.ResetPassword, email, req.Code);
            if (result != CodeCheck.Valid || code is null)
                return BadRequest(AuthCodeService.Message(result));

            var hash = BCrypt.Net.BCrypt.HashPassword(req.NewPassword);
            if (code.CoachId is int coachId)
            {
                var coach = await _db.Coaches.FirstAsync(c => c.Id == coachId);
                coach.PasswordHash = hash;
            }
            else if (code.RunnerId is int runnerId)
            {
                var runner = await _db.Runners.FirstAsync(r => r.Id == runnerId);
                runner.PasswordHash = hash;
            }
            await _db.SaveChangesAsync();

            return Ok(new { ok = true });
        }

        // ------------------------------------------------------------------ helpers

        /// <summary>
        /// Sesión del runner. Sin Google vinculado (y con Google habilitado), el token solo
        /// sirve para vincularlo.
        /// </summary>
        private async Task<IActionResult> RunnerSessionAsync(Runner runner)
        {
            var mustLinkGoogle = _google.IsEnabled && string.IsNullOrEmpty(runner.GoogleSubject);
            await TouchAsync(runner);
            return Ok(new
            {
                token = mustLinkGoogle ? _jwt.GenerateRunnerLinkToken(runner.Id) : _jwt.GenerateRunnerToken(runner.Id),
                role = "Runner",
                linkOnly = mustLinkGoogle,
                account = new
                {
                    mustLinkGoogle,
                    needsEmail = runner.EmailVerifiedAtUtc == null,
                    hasPassword = !string.IsNullOrEmpty(runner.PasswordHash),
                },
            });
        }

        private async Task TouchAsync(Runner runner)
        {
            runner.LastLoginAtUtc = UtcNow;
            await _db.SaveChangesAsync();
        }

        private async Task TouchAsync(Coach coach)
        {
            coach.LastLoginAtUtc = UtcNow;
            await _db.SaveChangesAsync();
        }
    }
}
