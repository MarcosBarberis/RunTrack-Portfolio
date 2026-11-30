using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;

namespace RunTrack.Api.Services
{
    public class JwtOptions
    {
        /// <summary>Clave de firma HMAC. Debe venir de una variable de entorno (Jwt__SecretKey).</summary>
        public string SecretKey { get; set; } = string.Empty;
        public string Issuer { get; set; } = "RunTrack.Api";
        public string Audience { get; set; } = "RunTrack.Clients";
        public int ExpirationHours { get; set; } = 12;

        public const int MinSecretLength = 32;

        // Valor de ejemplo que estuvo versionado: nunca debe usarse para firmar tokens reales.
        private const string PublishedPlaceholder = "your-super-secret-key-here-change-in-production";

        /// <summary>True si hay una clave propia y suficientemente larga para emitir tokens.</summary>
        public bool IsConfigured =>
            !string.IsNullOrWhiteSpace(SecretKey) &&
            SecretKey.Length >= MinSecretLength &&
            !string.Equals(SecretKey, PublishedPlaceholder, StringComparison.Ordinal);
    }

    public class JwtService
    {
        private readonly JwtOptions _options;

        public JwtService(IOptions<JwtOptions> options)
        {
            _options = options.Value;
        }

        public bool IsConfigured => _options.IsConfigured;

        public string GenerateCoachToken(int coachId) =>
            GenerateToken(new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, $"coach:{coachId}"),
                new Claim(ClaimTypes.Role, "Coach"),
                new Claim("coach_id", coachId.ToString()),
            });

        public string GenerateRunnerToken(int runnerId) =>
            GenerateToken(new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, $"runner:{runnerId}"),
                new Claim(ClaimTypes.Role, "Runner"),
                new Claim("runner_id", runnerId.ToString()),
            });

        /// <summary>
        /// Token corto de un runner que todavía no vinculó Google: solo sirve para vincularlo
        /// (ver <see cref="RunTrack.Api.Auth.LinkOnlyScope"/>).
        /// </summary>
        public string GenerateRunnerLinkToken(int runnerId) =>
            GenerateToken(new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, $"runner:{runnerId}"),
                new Claim(ClaimTypes.Role, "Runner"),
                new Claim("runner_id", runnerId.ToString()),
                new Claim(RunTrack.Api.Auth.LinkOnlyScope.ClaimType, RunTrack.Api.Auth.LinkOnlyScope.Value),
            }, TimeSpan.FromMinutes(30));

        private string GenerateToken(IEnumerable<Claim> claims, TimeSpan? lifetime = null)
        {
            if (!_options.IsConfigured)
                throw new InvalidOperationException("Jwt:SecretKey no está configurada.");

            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_options.SecretKey));
            var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var token = new JwtSecurityToken(
                issuer: _options.Issuer,
                audience: _options.Audience,
                claims: claims.Append(new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())),
                expires: DateTime.UtcNow.Add(lifetime ?? TimeSpan.FromHours(_options.ExpirationHours)),
                signingCredentials: credentials);

            return new JwtSecurityTokenHandler().WriteToken(token);
        }
    }
}
