using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Services.Accounts;
using RunTrack.Api.Services.Campaigns;
using RunTrack.Api.Services.Email;

namespace RunTrack.Api.Controllers
{
    /// <summary>Correos que el coach envía a los runners (todos, una categoría, cuota o documentación).</summary>
    [ApiController]
    [Route("api/coach/emails")]
    [Authorize(Policy = "CoachOnly")]
    public class CoachEmailsController : ControllerBase
    {
        private readonly RunTrackDbContext _db;
        private readonly EmailCampaignService _campaigns;
        private readonly EmailCampaignQueue _queue;
        private readonly AccountResolver _resolver;
        private readonly IEmailSender _email;

        public CoachEmailsController(
            RunTrackDbContext db,
            EmailCampaignService campaigns,
            EmailCampaignQueue queue,
            AccountResolver resolver,
            IEmailSender email)
        {
            _db = db;
            _campaigns = campaigns;
            _queue = queue;
            _resolver = resolver;
            _email = email;
        }

        public record CampaignRequest(string Subject, string Body, string Audience, int? CategoryId, List<int>? RunnerIds = null);
        public record TestRequest(string Subject, string Body);

        /// <summary>Cuántos runners recibirían el correo y quiénes no tienen correo cargado.</summary>
        [HttpGet("audience")]
        public async Task<IActionResult> Audience([FromQuery] string audience, [FromQuery] int? categoryId, [FromQuery] string? runnerIds = null)
        {
            if (!EmailAudience.Values.Contains(audience)) return BadRequest("Elegí a quién enviarlo.");
            if (audience == EmailAudience.Category && categoryId is null) return BadRequest("Elegí una categoría.");

            var ids = (runnerIds ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries)
                .Select(x => int.TryParse(x, out var n) ? n : 0).Where(n => n > 0).Distinct().ToList();
            var runners = await _campaigns.ResolveAudienceAsync(audience, categoryId, ids);
            return Ok(new
            {
                total = runners.Count,
                withEmail = runners.Count(r => r.HasEmail),
                withoutEmail = runners.Where(r => !r.HasEmail).Select(r => r.FullName).ToList(),
            });
        }

        /// <summary>Envía una prueba al correo del coach (tiene que estar confirmado en "Mi cuenta").</summary>
        [HttpPost("test")]
        public async Task<IActionResult> SendTest([FromBody] TestRequest req)
        {
            var problem = EmailCampaignService.Validate(req?.Subject, req?.Body, EmailAudience.All, null);
            if (problem is not null) return BadRequest(problem);

            var coach = await _resolver.GetCoachAsync(User);
            if (coach?.Email is null || coach.EmailVerifiedAtUtc is null)
                return BadRequest("Para enviarte una prueba, primero confirmá tu correo en \"Mi cuenta\".");

            await _email.SendAsync(_campaigns.Compose("[Prueba] " + req!.Subject, req.Body, coach.Email, coach.FullName));
            return Ok(new { sentTo = coach.Email });
        }

        /// <summary>Crea el envío y lo pone en cola. Responde enseguida; los correos salen en segundo plano.</summary>
        [HttpPost]
        public async Task<IActionResult> Create([FromBody] CampaignRequest req)
        {
            var problem = EmailCampaignService.Validate(req?.Subject, req?.Body, req?.Audience, req?.CategoryId, req?.RunnerIds);
            if (problem is not null) return BadRequest(problem);

            if (req!.Audience == EmailAudience.Category && !await _db.Categories.AnyAsync(c => c.Id == req.CategoryId))
                return BadRequest("La categoría no existe.");

            var coach = await _resolver.GetCoachAsync(User);
            var campaign = await _campaigns.CreateAsync(coach?.Id, req.Subject, req.Body, req.Audience, req.CategoryId, req.RunnerIds?.Distinct().ToList());
            if (campaign.RecipientsCount == 0)
                return BadRequest("Ningún runner de ese grupo tiene un correo confirmado todavía.");

            await _queue.EnqueueAsync(campaign.Id);
            return Accepted(new { campaign.Id, campaign.RecipientsCount });
        }

        /// <summary>Historial de envíos, del más nuevo al más viejo.</summary>
        [HttpGet]
        public async Task<IActionResult> List([FromQuery] int take = 30)
        {
            take = Math.Clamp(take, 1, 100);
            var items = await _db.EmailCampaigns
                .AsNoTracking()
                .OrderByDescending(c => c.CreatedAtUtc)
                .Take(take)
                .Select(c => new
                {
                    c.Id,
                    c.Subject,
                    c.Audience,
                    c.CategoryId,
                    CategoryName = _db.Categories.Where(k => k.Id == c.CategoryId).Select(k => k.Name).FirstOrDefault(),
                    c.Status,
                    c.RecipientsCount,
                    c.SentCount,
                    c.FailedCount,
                    c.CreatedAtUtc,
                    c.FinishedAtUtc,
                })
                .ToListAsync();
            return Ok(items);
        }

        /// <summary>Detalle de un envío con el estado de cada destinatario.</summary>
        [HttpGet("{id:int}")]
        public async Task<IActionResult> Get(int id)
        {
            var c = await _db.EmailCampaigns
                .AsNoTracking()
                .Include(x => x.Recipients)
                .FirstOrDefaultAsync(x => x.Id == id);
            if (c is null) return NotFound();

            return Ok(new
            {
                c.Id,
                c.Subject,
                c.Body,
                c.Audience,
                c.CategoryId,
                c.Status,
                c.RecipientsCount,
                c.SentCount,
                c.FailedCount,
                c.CreatedAtUtc,
                c.FinishedAtUtc,
                Recipients = c.Recipients
                    .OrderBy(r => r.FullName)
                    .Select(r => new { r.RunnerId, r.FullName, r.Email, r.Status, r.Error, r.SentAtUtc }),
            });
        }
    }
}
