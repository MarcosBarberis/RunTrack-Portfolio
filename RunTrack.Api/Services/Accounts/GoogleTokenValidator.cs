using Google.Apis.Auth;
using Microsoft.Extensions.Options;

namespace RunTrack.Api.Services.Accounts
{
    public record GoogleIdentity(string Subject, string Email, bool EmailVerified, string? Name);

    public interface IGoogleTokenValidator
    {
        bool IsEnabled { get; }

        /// <summary>Valida el ID token de "Iniciar sesión con Google". Devuelve null si no es válido.</summary>
        Task<GoogleIdentity?> ValidateAsync(string? idToken);
    }

    public class GoogleTokenValidator : IGoogleTokenValidator
    {
        private readonly AccountOptions _options;
        private readonly ILogger<GoogleTokenValidator> _logger;

        public GoogleTokenValidator(IOptions<AccountOptions> options, ILogger<GoogleTokenValidator> logger)
        {
            _options = options.Value;
            _logger = logger;
        }

        public bool IsEnabled => !string.IsNullOrWhiteSpace(_options.GoogleClientId);

        public async Task<GoogleIdentity?> ValidateAsync(string? idToken)
        {
            if (!IsEnabled || string.IsNullOrWhiteSpace(idToken)) return null;
            try
            {
                var payload = await GoogleJsonWebSignature.ValidateAsync(idToken,
                    new GoogleJsonWebSignature.ValidationSettings { Audience = new[] { _options.GoogleClientId } });
                return new GoogleIdentity(payload.Subject, payload.Email?.ToLowerInvariant() ?? "", payload.EmailVerified, payload.Name);
            }
            catch (InvalidJwtException ex)
            {
                _logger.LogInformation("Token de Google inválido: {Message}", ex.Message);
                return null;
            }
        }
    }
}
