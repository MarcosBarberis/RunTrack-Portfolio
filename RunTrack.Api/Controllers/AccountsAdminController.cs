using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using RunTrack.Api.Data;
using RunTrack.Api.Services.Accounts;

namespace RunTrack.Api.Controllers
{
    /// <summary>Estado de registro de las cuentas de los runners, para el coach.</summary>
    [ApiController]
    [Route("api/accounts")]
    [Authorize(Policy = "CoachOnly")]
    public class AccountsAdminController : ControllerBase
    {
        private readonly RunTrackDbContext _db;
        private readonly AccountOptions _options;

        public AccountsAdminController(RunTrackDbContext db, IOptions<AccountOptions> options)
        {
            _db = db;
            _options = options.Value;
        }

        [HttpGet("runners")]
        public async Task<IActionResult> Runners()
        {
            var runners = await _db.Runners
                .AsNoTracking()
                .Where(r => r.IsActive)
                .OrderBy(r => r.FullName)
                .Select(r => new
                {
                    r.Id,
                    r.FullName,
                    CategoryName = r.Category.Name,
                    Email = r.EmailVerifiedAtUtc != null ? r.Email : null,
                    EmailVerified = r.EmailVerifiedAtUtc != null,
                    HasPassword = r.PasswordHash != null,
                    GoogleLinked = r.GoogleSubject != null,
                    r.LastLoginAtUtc,
                })
                .ToListAsync();

            var runnerIds = runners.Select(r => r.Id).ToList();
            var withPasskey = (await _db.Passkeys.AsNoTracking()
                .Where(p => p.RunnerId != null && runnerIds.Contains(p.RunnerId.Value))
                .Select(p => p.RunnerId!.Value)
                .ToListAsync()).ToHashSet();

            return Ok(new
            {
                total = runners.Count,
                withEmail = runners.Count(r => r.EmailVerified),
                withPassword = runners.Count(r => r.HasPassword),
                withGoogle = runners.Count(r => r.GoogleLinked),
                withPasskey = withPasskey.Count,
                // El ingreso es solo con Google: la cuenta está lista cuando lo vinculó.
                complete = runners.Count(r => r.GoogleLinked),
                dniOnlyLoginUntil = (string?)null,
                runners = runners.Select(r => new
                {
                    r.Id, r.FullName, r.CategoryName, r.Email, r.EmailVerified, r.HasPassword, r.GoogleLinked,
                    HasPasskey = withPasskey.Contains(r.Id),
                    r.LastLoginAtUtc,
                }),
            });
        }

        /// <summary>
        /// Quita el Google vinculado (y los Face ID / huellas) de un runner, por ejemplo si perdió
        /// su cuenta de Google o se vinculó una equivocada. Vuelve a entrar con su DNI y vincula otra.
        /// </summary>
        [HttpDelete("runners/{id:int}/google")]
        public async Task<IActionResult> ResetRunnerGoogle(int id)
        {
            var runner = await _db.Runners.FirstOrDefaultAsync(r => r.Id == id);
            if (runner is null) return NotFound();

            runner.GoogleSubject = null;
            _db.Passkeys.RemoveRange(await _db.Passkeys.Where(p => p.RunnerId == id).ToListAsync());
            await _db.SaveChangesAsync();
            return NoContent();
        }
    }
}
