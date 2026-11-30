using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Models;
using RunTrack.Api.Services.Email;

namespace RunTrack.Api.Services.Campaigns
{
    public record AudienceRunner(int Id, string FullName, string? Email, bool HasEmail);

    /// <summary>Elige destinatarios, arma los correos y crea los envíos del coach.</summary>
    public class EmailCampaignService
    {
        public const int MaxSubjectLength = 200;
        public const int MaxBodyLength = 10_000;
        public const string NamePlaceholder = "{nombre}";

        private readonly RunTrackDbContext _db;
        private readonly EmailOptions _email;
        private readonly MembershipOptions _membership;
        private readonly TimeProvider _time;

        public EmailCampaignService(RunTrackDbContext db, IOptions<EmailOptions> email, IOptions<MembershipOptions> membership, TimeProvider time)
        {
            _db = db;
            _email = email.Value;
            _membership = membership.Value;
            _time = time;
        }

        private static DateTime Today => LocalClock.Today.ToDateTime(TimeOnly.MinValue);

        /// <summary>Runners activos que corresponden a la audiencia, con o sin correo verificado.</summary>
        public async Task<List<AudienceRunner>> ResolveAudienceAsync(string audience, int? categoryId, IReadOnlyCollection<int>? runnerIds = null)
        {
            var query = _db.Runners.AsNoTracking().Where(r => r.IsActive);
            if (audience == EmailAudience.Category)
                query = query.Where(r => r.CategoryId == categoryId);
            if (audience == EmailAudience.Selected)
            {
                var ids = (runnerIds ?? Array.Empty<int>()).ToList();
                query = query.Where(r => ids.Contains(r.Id));
            }

            var runners = await query.OrderBy(r => r.FullName).ToListAsync();
            var today = Today;

            IEnumerable<Runner> selected = audience switch
            {
                EmailAudience.FeeOverdue => runners.Where(r =>
                    MembershipRules.Fee(r, today, _membership).Status is FeeStatus.Overdue or FeeStatus.NotPaidYet),
                EmailAudience.FeeDueSoon => runners.Where(r => MembershipRules.Fee(r, today, _membership).Status == FeeStatus.DueSoon),
                EmailAudience.DocsPending => runners.Where(r => MembershipRules.HasDocsPending(r, today)),
                _ => runners,
            };

            return selected
                .Select(r =>
                {
                    var hasEmail = r.EmailVerifiedAtUtc != null && !string.IsNullOrEmpty(r.Email);
                    return new AudienceRunner(r.Id, r.FullName, hasEmail ? r.Email : null, hasEmail);
                })
                .ToList();
        }

        public static string? Validate(string? subject, string? body, string? audience, int? categoryId, IReadOnlyCollection<int>? runnerIds = null)
        {
            if (audience == EmailAudience.Selected && (runnerIds is null || runnerIds.Count == 0)) return "Elegí al menos un runner.";
            if (string.IsNullOrWhiteSpace(subject)) return "Escribí un asunto.";
            if (subject.Length > MaxSubjectLength) return $"El asunto puede tener hasta {MaxSubjectLength} caracteres.";
            if (string.IsNullOrWhiteSpace(body)) return "Escribí el mensaje.";
            if (body.Length > MaxBodyLength) return $"El mensaje puede tener hasta {MaxBodyLength} caracteres.";
            if (audience is null || !EmailAudience.Values.Contains(audience)) return "Elegí a quién enviarlo.";
            if (audience == EmailAudience.Category && categoryId is null) return "Elegí una categoría.";
            return null;
        }

        /// <summary>Crea el envío con sus destinatarios (solo quienes tienen correo verificado).</summary>
        public async Task<EmailCampaign> CreateAsync(int? coachId, string subject, string body, string audience, int? categoryId, IReadOnlyCollection<int>? runnerIds = null)
        {
            var recipients = (await ResolveAudienceAsync(audience, categoryId, runnerIds)).Where(r => r.HasEmail).ToList();
            var campaign = new EmailCampaign
            {
                CoachId = coachId,
                Subject = subject.Trim(),
                Body = body.Trim(),
                Audience = audience,
                CategoryId = audience == EmailAudience.Category ? categoryId : null,
                Status = recipients.Count == 0 ? EmailCampaignStatus.Sent : EmailCampaignStatus.Sending,
                RecipientsCount = recipients.Count,
                CreatedAtUtc = _time.GetUtcNow().UtcDateTime,
                FinishedAtUtc = recipients.Count == 0 ? _time.GetUtcNow().UtcDateTime : null,
                Recipients = recipients.Select(r => new EmailCampaignRecipient
                {
                    RunnerId = r.Id,
                    FullName = r.FullName,
                    Email = r.Email!,
                    Status = EmailRecipientStatus.Pending,
                }).ToList(),
            };
            _db.EmailCampaigns.Add(campaign);
            await _db.SaveChangesAsync();
            return campaign;
        }

        /// <summary>Arma el correo para una persona: reemplaza {nombre} y agrega el pie del grupo.</summary>
        public EmailMessage Compose(string subject, string body, string toAddress, string fullName)
        {
            var firstName = fullName.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "";
            var personalized = body.Replace(NamePlaceholder, firstName, StringComparison.OrdinalIgnoreCase);
            var personalizedSubject = subject.Replace(NamePlaceholder, firstName, StringComparison.OrdinalIgnoreCase);

            const string footer = "Recibís este correo porque sos parte de AF Running.";
            var text = $"{EmailMarkup.ToText(personalized)}\n\n—\n{footer}\n{_email.AppUrl}";

            var html = $"""
                <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px">
                  {EmailMarkup.ToHtml(personalized)}
                  <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 12px">
                  <p style="margin:0;color:#64748b;font-size:12px;line-height:1.5">{WebUtility.HtmlEncode(footer)}<br>
                    <a href="{WebUtility.HtmlEncode(_email.AppUrl)}" style="color:#16a34a">{WebUtility.HtmlEncode(_email.AppUrl.Replace("https://", ""))}</a></p>
                </div>
                """;

            return new EmailMessage(toAddress, fullName, personalizedSubject, text, html);
        }
    }
}
