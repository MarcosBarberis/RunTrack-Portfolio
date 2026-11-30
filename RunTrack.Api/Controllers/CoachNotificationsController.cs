using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Data;
using RunTrack.Api.Services;

namespace RunTrack.Api.Controllers
{
    /// <summary>Campanita del coach: mensajes que dejan los runners al cargar un entrenamiento.</summary>
    [ApiController]
    [Route("api/coach/notifications")]
    [Authorize(Policy = "CoachOnly")]
    public class CoachNotificationsController : ControllerBase
    {
        private readonly RunTrackDbContext _db;

        public CoachNotificationsController(RunTrackDbContext db) => _db = db;

        /// <summary>Notificaciones sin leer, de la más nueva a la más vieja.</summary>
        [HttpGet]
        public async Task<IActionResult> Unread([FromQuery] int take = 50)
        {
            take = Math.Clamp(take, 1, 100);
            var q = _db.Notifications.AsNoTracking()
                .Where(n => n.Type.StartsWith(CoachNotifications.Prefix) && !n.IsRead);

            var total = await q.CountAsync();
            var items = await q
                .OrderByDescending(n => n.CreatedAtUtc)
                .Take(take)
                .Select(n => new
                {
                    n.Id,
                    n.CreatedAtUtc,
                    n.RunnerId,
                    RunnerName = n.Runner != null ? n.Runner.FullName : "Runner eliminado",
                    n.Title,
                    n.Message,
                    HadPain = n.Type == CoachNotifications.WorkoutNoteWithPain,
                    n.TrainingEventId,
                })
                .ToListAsync();

            return Ok(new { unread = total, items });
        }

        [HttpPost("{id:int}/read")]
        public async Task<IActionResult> MarkRead(int id)
        {
            var n = await _db.Notifications.FirstOrDefaultAsync(x => x.Id == id && x.Type.StartsWith(CoachNotifications.Prefix));
            if (n is null) return NotFound();
            if (!n.IsRead)
            {
                n.IsRead = true;
                n.ReadAtUtc = DateTime.UtcNow;
                await _db.SaveChangesAsync();
            }
            return NoContent();
        }

        [HttpPost("read-all")]
        public async Task<IActionResult> MarkAllRead()
        {
            var unread = await _db.Notifications
                .Where(n => n.Type.StartsWith(CoachNotifications.Prefix) && !n.IsRead)
                .ToListAsync();
            var now = DateTime.UtcNow;
            foreach (var n in unread)
            {
                n.IsRead = true;
                n.ReadAtUtc = now;
            }
            await _db.SaveChangesAsync();
            return Ok(new { marked = unread.Count });
        }
    }
}
