using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Auth;
using RunTrack.Api.Data;
using RunTrack.Api.Services;
using RunTrack.Api.Services.Streaks;

namespace RunTrack.Api.Controllers
{
    /// <summary>Racha por semanas: la del runner (Mi Plan) y el ranking del coach.</summary>
    [ApiController]
    [Route("api/streaks")]
    public class StreaksController : ControllerBase
    {
        private readonly StreakService _streaks;
        private readonly RunTrackDbContext _db;

        public StreaksController(StreakService streaks, RunTrackDbContext db)
        {
            _streaks = streaks;
            _db = db;
        }

        private static string Status(WeeklyStreak.WeekStatus s) => s switch
        {
            WeeklyStreak.WeekStatus.Met => "met",
            WeeklyStreak.WeekStatus.Failed => "failed",
            WeeklyStreak.WeekStatus.Shielded => "shielded",
            WeeklyStreak.WeekStatus.Pending => "pending",
            _ => "empty",
        };

        private static object Week(WeeklyStreak.WeekResult w) => new
        {
            start = w.Start,
            end = w.Start.AddDays(6),
            offered = w.Offered,
            needed = w.Needed,
            done = w.Done,
            status = Status(w.Status),
            // Último día para cargar los entrenamientos de esa semana
            closesOn = w.Start.AddDays(6 + WeeklyStreak.SubmitGraceDays),
        };

        /// <summary>Racha del runner que inició sesión.</summary>
        [HttpGet("me")]
        [Authorize(Policy = "RunnerOnly")]
        public async Task<IActionResult> Me()
        {
            var runnerId = User.GetRunnerId();
            if (runnerId is null) return Forbid();

            var r = await _streaks.ComputeAsync(runnerId.Value);
            if (r is null) return NotFound();

            return Ok(new
            {
                current = r.Current,
                best = r.Best,
                thisWeek = Week(r.ThisWeek),
                days = r.ThisWeekDays.Select(d => new
                {
                    date = d.Date,
                    events = d.Events.Select(e => new { e.Id, e.Title, time = e.Time, e.Done }),
                }),
                lastWeek = r.LastClosedWeek is null ? null : Week(r.LastClosedWeek),
                shield = new
                {
                    availableThisMonth = r.ShieldAvailableThisMonth,
                    usedWeekStart = r.ShieldUsedWeekThisMonth,
                },
                nextMilestone = r.NextMilestone,
                milestones = WeeklyStreak.Milestones,
            });
        }

        /// <summary>Ranking de rachas de los runners activos.</summary>
        [HttpGet]
        [Authorize(Policy = "CoachOnly")]
        public async Task<IActionResult> Ranking()
        {
            var all = await _streaks.ComputeManyAsync(r => r.IsActive);
            var names = await _db.Runners.AsNoTracking()
                .Where(r => r.IsActive)
                .Select(r => new { r.Id, r.FullName, CategoryName = r.Category.Name })
                .ToListAsync();

            var rows = names
                .Where(n => all.ContainsKey(n.Id))
                .Select(n =>
                {
                    var r = all[n.Id];
                    return new
                    {
                        runnerId = n.Id,
                        fullName = n.FullName,
                        categoryName = n.CategoryName,
                        current = r.Current,
                        best = r.Best,
                        attendancePercent = StreakService.AttendancePercent(r),
                        shieldUsedThisMonth = !r.ShieldAvailableThisMonth,
                        thisWeek = Week(r.ThisWeek),
                    };
                })
                .OrderByDescending(x => x.current)
                .ThenByDescending(x => x.attendancePercent ?? -1)
                .ThenByDescending(x => x.best)
                .ThenBy(x => x.fullName)
                .ToList();

            return Ok(rows);
        }
    }
}
