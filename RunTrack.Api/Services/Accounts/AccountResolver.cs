using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using RunTrack.Api.Auth;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;

namespace RunTrack.Api.Services.Accounts
{
    /// <summary>
    /// Obtiene la cuenta (runner o coach) del usuario autenticado. Para el coach que entró
    /// con el login anterior (CoachAuth), crea su fila en Coaches la primera vez.
    /// </summary>
    public class AccountResolver
    {
        private readonly RunTrackDbContext _db;
        private readonly CoachAuthOptions _coachAuth;

        public AccountResolver(RunTrackDbContext db, IOptions<CoachAuthOptions> coachAuth)
        {
            _db = db;
            _coachAuth = coachAuth.Value;
        }

        public async Task<Runner?> GetRunnerAsync(ClaimsPrincipal user)
        {
            if (!user.IsRunner()) return null;
            var id = user.GetRunnerId();
            return id is null ? null : await _db.Runners.FirstOrDefaultAsync(r => r.Id == id.Value);
        }

        public async Task<Coach?> GetCoachAsync(ClaimsPrincipal user)
        {
            if (!user.IsCoach()) return null;

            if (int.TryParse(user.FindFirst("coach_id")?.Value, out var coachId))
                return await _db.Coaches.FirstOrDefaultAsync(c => c.Id == coachId && c.IsActive);

            // Token o llave del esquema anterior: el coach es el de CoachAuth.
            return await EnsureLegacyCoachAsync(_coachAuth.Username);
        }

        /// <summary>Devuelve (o crea) la cuenta del coach configurado en CoachAuth.</summary>
        public async Task<Coach?> EnsureLegacyCoachAsync(string? username)
        {
            if (string.IsNullOrWhiteSpace(username)) return null;

            var coach = await _db.Coaches.FirstOrDefaultAsync(c => c.LegacyUsername == username);
            if (coach is not null) return coach.IsActive ? coach : null;

            coach = new Coach { FullName = "Coach", LegacyUsername = username, CreatedAtUtc = DateTime.UtcNow };
            _db.Coaches.Add(coach);
            await _db.SaveChangesAsync();
            return coach;
        }

        /// <summary>True si el correo ya pertenece a otra cuenta (runner o coach).</summary>
        public async Task<bool> EmailInUseAsync(string email, int? exceptRunnerId = null, int? exceptCoachId = null) =>
            await _db.Runners.AnyAsync(r => r.Email == email && r.Id != exceptRunnerId) ||
            await _db.Coaches.AnyAsync(c => c.Email == email && c.Id != exceptCoachId);

        public async Task<bool> GoogleInUseAsync(string subject, int? exceptRunnerId = null, int? exceptCoachId = null) =>
            await _db.Runners.AnyAsync(r => r.GoogleSubject == subject && r.Id != exceptRunnerId) ||
            await _db.Coaches.AnyAsync(c => c.GoogleSubject == subject && c.Id != exceptCoachId);
    }
}
