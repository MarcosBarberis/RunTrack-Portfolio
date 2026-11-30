using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Data;
using RunTrack.Api.Services.Streaks;

namespace RunTrack.Api.Services
{
    /// <summary>
    /// Carga los datos y calcula la racha por semanas (ver WeeklyStreak). Guarda el resultado en
    /// Runner.CurrentStreak / BestStreak para las pantallas que solo muestran el número.
    /// </summary>
    public sealed class StreakService
    {
        private readonly RunTrackDbContext _db;
        private readonly ILogger<StreakService> _logger;

        public StreakService(RunTrackDbContext db, ILogger<StreakService> logger)
        {
            _db = db;
            _logger = logger;
        }

        /// <summary>Compatibilidad: se llama al cargar un entrenamiento.</summary>
        public Task RecalculateRunnerStreakAsync(int runnerId) => ComputeAsync(runnerId);

        public async Task<WeeklyStreak.Result?> ComputeAsync(int runnerId)
        {
            var all = await ComputeManyAsync(r => r.Id == runnerId);
            return all.TryGetValue(runnerId, out var res) ? res : null;
        }

        /// <summary>Racha de todos los runners que cumplen el filtro, con dos consultas en total.</summary>
        public async Task<Dictionary<int, WeeklyStreak.Result>> ComputeManyAsync(
            System.Linq.Expressions.Expression<Func<Domain.Entities.Runner, bool>> filter)
        {
            var today = LocalClock.Today;
            var weekEnd = WeeklyStreak.WeekStart(today).AddDays(6);

            var runners = await _db.Runners.Where(filter).ToListAsync();
            if (runners.Count == 0) return new();
            var runnerIds = runners.Select(r => r.Id).ToList();

            var events = await _db.TrainingEvents.AsNoTracking()
                .Where(e => e.IsActive && e.Date <= weekEnd)
                .Select(e => new { e.Id, e.Date, e.Time, e.Title, e.CategoryId })
                .ToListAsync();

            var done = await _db.WorkoutLogs.AsNoTracking()
                .Where(w => runnerIds.Contains(w.RunnerId) && w.TrainingEventId != null && !w.IsSelfRegistered)
                .Select(w => new { w.RunnerId, EventId = w.TrainingEventId!.Value })
                .ToListAsync();
            var doneByRunner = done.GroupBy(d => d.RunnerId)
                .ToDictionary(g => g.Key, g => (IReadOnlySet<int>)g.Select(x => x.EventId).ToHashSet());

            var eventById = events.ToDictionary(e => e.Id);
            var result = new Dictionary<int, WeeklyStreak.Result>();
            var changed = false;

            foreach (var runner in runners)
            {
                var doneIds = doneByRunner.TryGetValue(runner.Id, out var d) ? d : new HashSet<int>();

                // Entrenamientos que tuvo: los de su categoría (o generales) y los que cargó de
                // otra categoría (por ejemplo, antes de un cambio de categoría).
                var mine = events
                    .Where(e => e.CategoryId == null || e.CategoryId == runner.CategoryId)
                    .Select(e => e.Id)
                    .Concat(doneIds.Where(eventById.ContainsKey))
                    .Distinct()
                    .Select(id => eventById[id])
                    .Select(e => new WeeklyStreak.EventItem(e.Id, e.Date, e.Time, e.Title));

                var res = WeeklyStreak.Compute(mine, doneIds, today);
                result[runner.Id] = res;

                if (runner.CurrentStreak != res.Current || runner.BestStreak != res.Best)
                {
                    runner.CurrentStreak = res.Current;
                    runner.BestStreak = res.Best;
                    changed = true;
                }
            }

            if (changed)
            {
                try { await _db.SaveChangesAsync(); }
                catch (Exception ex) { _logger.LogWarning(ex, "No se pudo guardar la racha calculada."); }
            }

            return result;
        }

        /// <summary>% de entrenamientos cargados en las últimas N semanas cerradas.</summary>
        public static int? AttendancePercent(WeeklyStreak.Result r, int weeks = 8)
        {
            var closed = r.Weeks
                .Where(w => w.Status is WeeklyStreak.WeekStatus.Met or WeeklyStreak.WeekStatus.Failed or WeeklyStreak.WeekStatus.Shielded)
                .TakeLast(weeks)
                .ToList();
            var offered = closed.Sum(w => w.Offered);
            return offered == 0 ? null : (int)Math.Round(100.0 * closed.Sum(w => Math.Min(w.Done, w.Offered)) / offered);
        }
    }
}
