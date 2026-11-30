using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Auth;
using RunTrack.Api.Contracts;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Services;

namespace RunTrack.Api.Controllers
{
    [ApiController]
    [Route("api/training-events")]
    public class TrainingEventsController : ControllerBase
    {
        private readonly RunTrackDbContext _context;

        public TrainingEventsController(RunTrackDbContext context)
        {
            _context = context;
        }
        [Authorize(Policy = "CoachOnly")]
        [HttpGet]
        public async Task<IActionResult> GetAll([FromQuery] DateOnly? from = null, [FromQuery] DateOnly? to = null)
        {
            var query = _context.TrainingEvents
                .Include(e => e.Category)
                .AsQueryable();

            if (from is not null) query = query.Where(e => e.Date >= from);
            if (to is not null) query = query.Where(e => e.Date <= to);

            var items = await query
                .OrderByDescending(e => e.Date)
                .ThenByDescending(e => e.Time)
                .ToListAsync();

            return Ok(items);
        }
        [Authorize(Policy = "CoachOnly")]
        [HttpPost]
        public async Task<IActionResult> Create(TrainingEventCreateDto dto)
        {
            if (dto.CategoryId is not null &&
                !await _context.Categories.AnyAsync(c => c.Id == dto.CategoryId))
                return BadRequest("CategoryId no existe.");

            var entity = new TrainingEvent
            {
                Date = dto.Date,
                Time = dto.Time,
                Title = dto.Title,
                Location = dto.Location,
                Notes = dto.Notes,
                CategoryId = dto.CategoryId
            };

            _context.TrainingEvents.Add(entity);
            await _context.SaveChangesAsync();

            return CreatedAtAction(nameof(GetById), new { id = entity.Id }, new { entity.Id });
        }
        [Authorize(Policy = "CoachOnly")]
        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetById(int id)
        {
            var ev = await _context.TrainingEvents
                .AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == id);

            if (ev is null) return NotFound();
            return Ok(ev);
        }
        [Authorize(Policy = "CoachOnly")]
        [HttpPut("{id:int}")]
        public async Task<IActionResult> Update(int id, [FromBody] TrainingEventUpsertDto dto)
        {
            // Validación CategoryId si viene
            if (dto.CategoryId is not null &&
                !await _context.Categories.AnyAsync(c => c.Id == dto.CategoryId))
                return BadRequest("CategoryId no existe.");

            var ev = await _context.TrainingEvents.FindAsync(id);
            if (ev is null) return NotFound();

            // Actualizar campos (según tu entidad real)
            ev.Date = dto.Date;
            ev.Time = dto.Time;
            ev.Title = string.IsNullOrWhiteSpace(dto.Title) ? null : dto.Title.Trim();
            ev.Location = string.IsNullOrWhiteSpace(dto.Location) ? null : dto.Location.Trim();
            ev.Notes = string.IsNullOrWhiteSpace(dto.Notes) ? null : dto.Notes.Trim();
            ev.CategoryId = dto.CategoryId;

            await _context.SaveChangesAsync();
            return NoContent();
        }
        [Authorize(Policy = "CoachOnly")]
        [HttpPatch("{id:int}/status")]
        public async Task<IActionResult> UpdateStatus(int id, [FromBody] UpdateStatusDto dto)
        {
            var ev = await _context.TrainingEvents.FindAsync(id);
            if (ev is null) return NotFound();

            ev.IsActive = dto.IsActive;
            await _context.SaveChangesAsync();

            return Ok(new { ev.Id, ev.IsActive });
        }

        /// <summary>Elimina definitivamente un entrenamiento que ningún runner cargó.</summary>
        [Authorize(Policy = "CoachOnly")]
        [HttpDelete("{id:int}")]
        public async Task<IActionResult> Delete(int id)
        {
            var ev = await _context.TrainingEvents.FindAsync(id);
            if (ev is null) return NotFound();

            var problem = await DeleteGuard.TrainingEventAsync(_context, id);
            if (problem is not null) return Conflict(problem);

            await DeleteGuard.RemoveTrainingEventLeftoversAsync(_context, id);
            _context.TrainingEvents.Remove(ev);
            await _context.SaveChangesAsync();
            return NoContent();
        }
        /// <summary>Días hacia adelante que ve el runner.</summary>
        public const int RunnerFutureDays = 15;
        /// <summary>Largo máximo del rango que puede pedir el runner (hacia atrás puede ir tan lejos como quiera).</summary>
        public const int RunnerMaxRangeDays = 366;
        /// <summary>Días después del entrenamiento en que todavía se puede cargar (igual que RunnerActionsPolicy).</summary>
        public const int RunnerSubmitGraceDays = 2;

        /// <summary>
        /// Entrenamientos del runner (su categoría o generales) con lo que ya cargó.
        /// Sin parámetros: de 15 días atrás a 15 adelante. Con from/to se puede ir hacia atrás
        /// todo lo que se quiera, en rangos de hasta un año y nunca más de 15 días adelante.
        /// </summary>
        [Authorize(Policy = "RunnerOnly")]
        [HttpGet("my")]
        public async Task<IActionResult> GetMy([FromQuery] DateTime? from = null, [FromQuery] DateTime? to = null)
        {
            var runner = await CurrentRunnerAsync();
            if (runner.Error is not null) return runner.Error;

            var today = LocalClock.Today;
            var maxTo = today.AddDays(RunnerFutureDays);

            var toDate = to.HasValue ? DateOnly.FromDateTime(to.Value) : maxTo;
            if (toDate > maxTo) toDate = maxTo;

            var fromDate = from.HasValue ? DateOnly.FromDateTime(from.Value) : today.AddDays(-15);
            if (fromDate > toDate)
                return BadRequest("La fecha \"desde\" tiene que ser anterior a la fecha \"hasta\".");
            if (toDate.DayNumber - fromDate.DayNumber > RunnerMaxRangeDays)
                return BadRequest("Elegí un rango de hasta un año.");

            var items = await RunnerEventsQuery(runner.Runner!)
                .Where(e => e.Date >= fromDate && e.Date <= toDate)
                .OrderBy(e => e.Date)
                .ThenBy(e => e.Time)
                .ToListAsync();

            return Ok(await WithMyResultsAsync(items, runner.Runner!.Id, today));
        }

        /// <summary>Un entrenamiento del runner, sin límite de fechas (para abrirlo desde "Anteriores").</summary>
        [Authorize(Policy = "RunnerOnly")]
        [HttpGet("my/{id:int}")]
        public async Task<IActionResult> GetMyById(int id)
        {
            var runner = await CurrentRunnerAsync();
            if (runner.Error is not null) return runner.Error;

            var ev = await RunnerEventsQuery(runner.Runner!).FirstOrDefaultAsync(e => e.Id == id);
            if (ev is null) return NotFound("El entrenamiento no existe o no es de tu categoría.");

            return Ok((await WithMyResultsAsync(new List<TrainingEvent> { ev }, runner.Runner!.Id, LocalClock.Today))[0]);
        }

        private async Task<(Runner? Runner, IActionResult? Error)> CurrentRunnerAsync()
        {
            var runnerId = User.GetRunnerId();
            if (runnerId is null) return (null, Forbid());

            var runner = await _context.Runners.AsNoTracking().FirstOrDefaultAsync(r => r.Id == runnerId.Value);
            if (runner is null) return (null, NotFound("Runner no existe."));
            if (!runner.IsActive)
                return (null, StatusCode(403, "Runner fuera de actividad, contactarse con su profesor para más info."));
            return (runner, null);
        }

        private IQueryable<TrainingEvent> RunnerEventsQuery(Runner runner) =>
            _context.TrainingEvents
                .AsNoTracking()
                .Where(e => e.IsActive)
                .Where(e => e.CategoryId == null || e.CategoryId == runner.CategoryId);

        private async Task<List<RunnerTrainingEventDto>> WithMyResultsAsync(List<TrainingEvent> events, int runnerId, DateOnly today)
        {
            var ids = events.Select(e => e.Id).ToList();
            var logs = await _context.WorkoutLogs
                .AsNoTracking()
                .Where(w => w.RunnerId == runnerId && w.TrainingEventId != null && ids.Contains(w.TrainingEventId.Value))
                .Select(w => new { EventId = w.TrainingEventId!.Value, w.DistanceKm, w.DurationMin, w.Rpe, w.HadPain })
                .ToListAsync();
            var byEvent = logs.GroupBy(l => l.EventId).ToDictionary(g => g.Key, g => g.First());

            return events.Select(e =>
            {
                byEvent.TryGetValue(e.Id, out var log);
                var submitUntil = e.Date.AddDays(RunnerSubmitGraceDays);
                return new RunnerTrainingEventDto
                {
                    Id = e.Id,
                    Date = e.Date,
                    Time = e.Time,
                    Title = e.Title,
                    Location = e.Location,
                    Notes = e.Notes,
                    CategoryId = e.CategoryId,
                    IsActive = e.IsActive,
                    Completed = log is not null,
                    SubmitUntil = submitUntil,
                    CanSubmit = log is null && e.Date <= today && today <= submitUntil,
                    MyResult = log is null ? null : new RunnerTrainingResultDto
                    {
                        DistanceKm = log.DistanceKm,
                        DurationMin = log.DurationMin,
                        Rpe = log.Rpe,
                        HadPain = log.HadPain,
                    },
                };
            }).ToList();
        }
    }

    public class RunnerTrainingEventDto
    {
        public int Id { get; set; }
        public DateOnly Date { get; set; }
        public TimeOnly Time { get; set; }
        public string Title { get; set; } = "";
        public string? Location { get; set; }
        public string? Notes { get; set; }
        public int? CategoryId { get; set; }
        public bool IsActive { get; set; }
        /// <summary>El runner ya cargó este entrenamiento.</summary>
        public bool Completed { get; set; }
        /// <summary>Último día para cargarlo.</summary>
        public DateOnly SubmitUntil { get; set; }
        /// <summary>Hoy se puede cargar (ya pasó o es hoy, no venció el plazo y no está cargado).</summary>
        public bool CanSubmit { get; set; }
        public RunnerTrainingResultDto? MyResult { get; set; }
    }

    public class RunnerTrainingResultDto
    {
        public decimal DistanceKm { get; set; }
        public decimal DurationMin { get; set; }
        public int Rpe { get; set; }
        public bool HadPain { get; set; }
    }
}
