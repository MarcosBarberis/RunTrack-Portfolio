using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Services.Email;

namespace RunTrack.Api.Services.Accounts.Passkeys
{
    // Formato JSON de @simplewebauthn/browser (RegistrationResponseJSON / AuthenticationResponseJSON).
    public record PasskeyRegistrationData(
        string ClientDataJSON, string AttestationObject, string? AuthenticatorData,
        string? PublicKey, int? PublicKeyAlgorithm);
    public record PasskeyRegistrationCredential(string Id, string RawId, string Type, PasskeyRegistrationData Response);

    public record PasskeyAssertionData(string ClientDataJSON, string AuthenticatorData, string Signature, string? UserHandle);
    public record PasskeyAssertionCredential(string Id, string RawId, string Type, PasskeyAssertionData Response);

    /// <summary>Dueño de una credencial: un runner o un coach.</summary>
    public sealed record PasskeyOwner(int? RunnerId, int? CoachId, string UserName, string DisplayName)
    {
        public string Key => RunnerId is int r ? $"runner:{r}" : $"coach:{CoachId}";
        public byte[] UserHandle => Encoding.UTF8.GetBytes(Key);
    }

    /// <summary>Alta e ingreso con Face ID / huella (WebAuthn).</summary>
    public class PasskeyService
    {
        public const int MaxPerAccount = 10;
        private static readonly TimeSpan ChallengeLifetime = TimeSpan.FromMinutes(5);
        private const int TimeoutMs = 120_000;

        private readonly RunTrackDbContext _db;
        private readonly IMemoryCache _cache;
        private readonly TimeProvider _time;

        public string RpId { get; }
        public IReadOnlyCollection<string> Origins { get; }
        public bool IsEnabled => _enabled && RpId.Length > 0 && Origins.Count > 0;
        private readonly bool _enabled;

        public PasskeyService(
            RunTrackDbContext db,
            IMemoryCache cache,
            IOptions<AccountOptions> accounts,
            IOptions<EmailOptions> email,
            TimeProvider time)
        {
            _db = db;
            _cache = cache;
            _time = time;
            _enabled = accounts.Value.PasskeysEnabled;

            Uri.TryCreate(email.Value.AppUrl, UriKind.Absolute, out var appUrl);
            RpId = !string.IsNullOrWhiteSpace(accounts.Value.PasskeyRpId)
                ? accounts.Value.PasskeyRpId.Trim()
                : appUrl?.Host ?? "";
            Origins = accounts.Value.PasskeyOrigins.Length > 0
                ? accounts.Value.PasskeyOrigins.Select(o => o.Trim().TrimEnd('/')).ToArray()
                : appUrl is null ? Array.Empty<string>() : new[] { appUrl.GetLeftPart(UriPartial.Authority) };
        }

        private DateTime UtcNow => _time.GetUtcNow().UtcDateTime;

        private IQueryable<Passkey> Of(PasskeyOwner owner) =>
            owner.RunnerId is int r
                ? _db.Passkeys.Where(p => p.RunnerId == r)
                : _db.Passkeys.Where(p => p.CoachId == owner.CoachId);

        public async Task<List<Passkey>> ListAsync(PasskeyOwner owner) =>
            await Of(owner).OrderByDescending(p => p.CreatedAtUtc).ToListAsync();

        // ------------------------------------------------------------------ alta

        /// <summary>Opciones para navigator.credentials.create() (PublicKeyCredentialCreationOptionsJSON).</summary>
        public async Task<object> RegistrationOptionsAsync(PasskeyOwner owner)
        {
            var challenge = RandomNumberGenerator.GetBytes(32);
            _cache.Set($"passkey:reg:{owner.Key}", challenge, ChallengeLifetime);

            var existing = await Of(owner).Select(p => p.CredentialId).ToListAsync();
            return new
            {
                rp = new { id = RpId, name = "AF Running" },
                user = new { id = WebAuthn.ToBase64Url(owner.UserHandle), name = owner.UserName, displayName = owner.DisplayName },
                challenge = WebAuthn.ToBase64Url(challenge),
                pubKeyCredParams = new[]
                {
                    new { type = "public-key", alg = WebAuthn.ES256 },
                    new { type = "public-key", alg = WebAuthn.RS256 },
                },
                timeout = TimeoutMs,
                attestation = "none",
                authenticatorSelection = new
                {
                    authenticatorAttachment = "platform",
                    residentKey = "required",
                    requireResidentKey = true,
                    userVerification = "required",
                },
                excludeCredentials = existing.Select(id => new { id, type = "public-key" }),
            };
        }

        /// <summary>Verifica y guarda la credencial nueva. Lanza WebAuthnException si algo no cierra.</summary>
        public async Task<Passkey> RegisterAsync(PasskeyOwner owner, PasskeyRegistrationCredential? credential, string? name)
        {
            var key = $"passkey:reg:{owner.Key}";
            if (!_cache.TryGetValue(key, out byte[]? challenge) || challenge is null)
                throw new WebAuthn.WebAuthnException("La solicitud venció. Probá de nuevo.");
            _cache.Remove(key);

            if (credential?.Response is null || credential.Type != "public-key")
                throw new WebAuthn.WebAuthnException("La respuesta del dispositivo es inválida.");
            if (string.IsNullOrEmpty(credential.Response.PublicKey) || string.IsNullOrEmpty(credential.Response.AuthenticatorData) ||
                credential.Response.PublicKeyAlgorithm is null)
                throw new WebAuthn.WebAuthnException("Este navegador no es compatible. Actualizalo o probá con otro.");

            var created = WebAuthn.VerifyRegistration(
                new WebAuthn.Expected(challenge, RpId, Origins),
                credential.RawId, credential.Response.ClientDataJSON, credential.Response.AuthenticatorData,
                credential.Response.PublicKey, credential.Response.PublicKeyAlgorithm.Value);

            var credentialId = WebAuthn.ToBase64Url(created.CredentialId);
            if (await _db.Passkeys.AnyAsync(p => p.CredentialId == credentialId))
                throw new WebAuthn.WebAuthnException("Este dispositivo ya está activado.");
            if (await Of(owner).CountAsync() >= MaxPerAccount)
                throw new WebAuthn.WebAuthnException($"Podés tener hasta {MaxPerAccount} dispositivos. Quitá alguno que ya no uses.");

            var passkey = new Passkey
            {
                RunnerId = owner.RunnerId,
                CoachId = owner.CoachId,
                CredentialId = credentialId,
                PublicKey = created.PublicKeySpki,
                Algorithm = created.Algorithm,
                SignCount = created.SignCount,
                Name = CleanName(name),
                CreatedAtUtc = UtcNow,
            };
            _db.Passkeys.Add(passkey);
            await _db.SaveChangesAsync();
            return passkey;
        }

        // ------------------------------------------------------------------ ingreso

        /// <summary>Opciones para navigator.credentials.get(). Sin lista de credenciales: el dispositivo ofrece las suyas.</summary>
        public (string RequestId, object Options) LoginOptions()
        {
            var challenge = RandomNumberGenerator.GetBytes(32);
            var requestId = WebAuthn.ToBase64Url(RandomNumberGenerator.GetBytes(16));
            _cache.Set($"passkey:login:{requestId}", challenge, ChallengeLifetime);

            return (requestId, new
            {
                challenge = WebAuthn.ToBase64Url(challenge),
                timeout = TimeoutMs,
                rpId = RpId,
                userVerification = "required",
                allowCredentials = Array.Empty<object>(),
            });
        }

        /// <summary>Verifica el ingreso y devuelve la credencial usada (con su dueño).</summary>
        public async Task<Passkey> LoginAsync(string? requestId, PasskeyAssertionCredential? credential)
        {
            var key = $"passkey:login:{requestId}";
            if (string.IsNullOrEmpty(requestId) || !_cache.TryGetValue(key, out byte[]? challenge) || challenge is null)
                throw new WebAuthn.WebAuthnException("La solicitud venció. Probá de nuevo.");
            _cache.Remove(key);

            if (credential?.Response is null || credential.Type != "public-key")
                throw new WebAuthn.WebAuthnException("La respuesta del dispositivo es inválida.");

            // Normaliza el id (sin relleno, alfabeto base64url) antes de buscarlo.
            var credentialId = WebAuthn.ToBase64Url(WebAuthn.FromBase64Url(credential.RawId));
            var passkey = await _db.Passkeys.FirstOrDefaultAsync(p => p.CredentialId == credentialId)
                ?? throw new WebAuthn.WebAuthnException("Este dispositivo ya no está activado. Entrá con Google y volvé a activarlo desde Mi cuenta.");

            if (!string.IsNullOrEmpty(credential.Response.UserHandle))
            {
                var expected = passkey.RunnerId is int r ? $"runner:{r}" : $"coach:{passkey.CoachId}";
                if (!WebAuthn.FromBase64Url(credential.Response.UserHandle).AsSpan().SequenceEqual(Encoding.UTF8.GetBytes(expected)))
                    throw new WebAuthn.WebAuthnException("La credencial no corresponde a esta cuenta.");
            }

            var count = WebAuthn.VerifyAssertion(
                new WebAuthn.Expected(challenge, RpId, Origins),
                credential.Response.ClientDataJSON, credential.Response.AuthenticatorData, credential.Response.Signature,
                passkey.PublicKey, passkey.Algorithm, (uint)Math.Clamp(passkey.SignCount, 0, uint.MaxValue));

            passkey.SignCount = count;
            passkey.LastUsedAtUtc = UtcNow;
            await _db.SaveChangesAsync();
            return passkey;
        }

        private static string CleanName(string? name)
        {
            var n = new string((name ?? "").Where(c => !char.IsControl(c)).ToArray()).Trim();
            if (n.Length == 0) n = "Dispositivo";
            return n.Length > 80 ? n[..80] : n;
        }
    }
}
