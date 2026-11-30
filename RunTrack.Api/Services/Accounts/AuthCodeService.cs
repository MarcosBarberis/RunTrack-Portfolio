using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;

namespace RunTrack.Api.Services.Accounts
{
    public enum CodeCheck { Valid, Invalid, Expired, TooManyAttempts }

    /// <summary>Genera y valida códigos de 6 dígitos de un solo uso. Solo se guarda su hash.</summary>
    public class AuthCodeService
    {
        private readonly RunTrackDbContext _db;
        private readonly AccountOptions _options;
        private readonly TimeProvider _time;

        public AuthCodeService(RunTrackDbContext db, IOptions<AccountOptions> options, TimeProvider time)
        {
            _db = db;
            _options = options.Value;
            _time = time;
        }

        public int ValidityMinutes => _options.CodeValidityMinutes;

        /// <summary>Cantidad de códigos enviados a un correo en la última hora (para limitar envíos).</summary>
        public Task<int> SentInLastHourAsync(string email)
        {
            var since = _time.GetUtcNow().UtcDateTime.AddHours(-1);
            return _db.AuthCodes.CountAsync(c => c.Email == email && c.CreatedAtUtc >= since);
        }

        public const int MaxCodesPerHour = 5;

        /// <summary>Crea un código nuevo e invalida los anteriores del mismo propósito y correo.</summary>
        public async Task<string> CreateAsync(string purpose, string email, int? runnerId, int? coachId)
        {
            var now = _time.GetUtcNow().UtcDateTime;

            var previous = await _db.AuthCodes
                .Where(c => c.Email == email && c.Purpose == purpose && c.ConsumedAtUtc == null)
                .ToListAsync();
            foreach (var p in previous) p.ConsumedAtUtc = now;

            var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
            _db.AuthCodes.Add(new AuthCode
            {
                Purpose = purpose,
                Email = email,
                RunnerId = runnerId,
                CoachId = coachId,
                CodeHash = Hash(code),
                CreatedAtUtc = now,
                ExpiresAtUtc = now.AddMinutes(_options.CodeValidityMinutes),
            });
            await _db.SaveChangesAsync();
            return code;
        }

        /// <summary>Valida el último código vigente. Si es correcto, lo consume.</summary>
        public async Task<(CodeCheck result, AuthCode? code)> ConsumeAsync(string purpose, string email, string? input)
        {
            var now = _time.GetUtcNow().UtcDateTime;
            var current = await _db.AuthCodes
                .Where(c => c.Email == email && c.Purpose == purpose && c.ConsumedAtUtc == null)
                .OrderByDescending(c => c.CreatedAtUtc)
                .FirstOrDefaultAsync();

            if (current is null) return (CodeCheck.Invalid, null);
            if (current.ExpiresAtUtc < now) return (CodeCheck.Expired, null);
            if (current.Attempts >= _options.MaxCodeAttempts) return (CodeCheck.TooManyAttempts, null);

            var digits = new string((input ?? "").Where(char.IsDigit).ToArray());
            var ok = digits.Length == 6 &&
                     CryptographicOperations.FixedTimeEquals(
                         Encoding.ASCII.GetBytes(Hash(digits)),
                         Encoding.ASCII.GetBytes(current.CodeHash));

            if (!ok)
            {
                current.Attempts++;
                await _db.SaveChangesAsync();
                return (current.Attempts >= _options.MaxCodeAttempts ? CodeCheck.TooManyAttempts : CodeCheck.Invalid, null);
            }

            current.ConsumedAtUtc = now;
            await _db.SaveChangesAsync();
            return (CodeCheck.Valid, current);
        }

        private static string Hash(string code) =>
            Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("runtrack-code:" + code)));

        public static string Message(CodeCheck result) => result switch
        {
            CodeCheck.Expired => "El código venció. Pedí uno nuevo.",
            CodeCheck.TooManyAttempts => "Demasiados intentos. Pedí un código nuevo.",
            _ => "El código no es correcto.",
        };
    }
}
