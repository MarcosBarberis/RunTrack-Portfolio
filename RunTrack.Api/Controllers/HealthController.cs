using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using RunTrack.Api.Auth;
using RunTrack.Api.Services;
using RunTrack.Api.Services.Accounts;
using RunTrack.Api.Services.Email;

namespace RunTrack.Api.Controllers
{
    [ApiController]
    [Route("api/health")]
    [AllowAnonymous]
    public class HealthController : ControllerBase
    {
        private readonly JwtOptions _jwt;
        private readonly ApiKeyOptions _legacy;
        private readonly EmailOptions _email;
        private readonly AccountOptions _accounts;

        public HealthController(IOptions<JwtOptions> jwt, IOptions<ApiKeyOptions> legacy,
            IOptions<EmailOptions> email, IOptions<AccountOptions> accounts)
        {
            _jwt = jwt.Value;
            _legacy = legacy.Value;
            _email = email.Value;
            _accounts = accounts.Value;
        }

        /// <summary>
        /// Estado del servicio. Indica si los tokens JWT están listos y si el esquema
        /// anterior de llaves sigue activo (sin exponer ningún valor secreto).
        /// </summary>
        [HttpGet]
        public IActionResult Get() => Ok(new
        {
            status = "ok",
            service = "RunTrack.Api",
            auth = new
            {
                jwtConfigured = _jwt.IsConfigured,
                legacyApiKeysEnabled = _legacy.LegacyApiKeysEnabled,
                emailConfigured = _email.IsConfigured,
                emailProvider = _email.Provider,
                googleConfigured = !string.IsNullOrWhiteSpace(_accounts.GoogleClientId),
                dniOnlyLoginUntil = _accounts.DniOnlyLoginUntil?.ToString("yyyy-MM-dd"),
            },
        });
    }
}
