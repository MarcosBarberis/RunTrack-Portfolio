using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Services.Email;

namespace RunTrack.Api.Services.Campaigns
{
    /// <summary>Cola en memoria de envíos pendientes.</summary>
    public class EmailCampaignQueue
    {
        private readonly Channel<int> _channel = Channel.CreateUnbounded<int>();
        public ValueTask EnqueueAsync(int campaignId) => _channel.Writer.WriteAsync(campaignId);
        public IAsyncEnumerable<int> ReadAllAsync(CancellationToken ct) => _channel.Reader.ReadAllAsync(ct);
    }

    /// <summary>
    /// Envía los correos de los envíos en segundo plano, uno por uno, para no trabar la API.
    /// Al arrancar retoma los que hayan quedado a medias (por ejemplo, tras un reinicio).
    /// </summary>
    public class EmailCampaignWorker : BackgroundService
    {
        /// <summary>Pausa entre correos para no superar los límites de Gmail.</summary>
        public static TimeSpan DelayBetweenEmails { get; set; } = TimeSpan.FromMilliseconds(400);

        private readonly IServiceScopeFactory _scopes;
        private readonly EmailCampaignQueue _queue;
        private readonly ILogger<EmailCampaignWorker> _logger;

        public EmailCampaignWorker(IServiceScopeFactory scopes, EmailCampaignQueue queue, ILogger<EmailCampaignWorker> logger)
        {
            _scopes = scopes;
            _queue = queue;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            await ResumePendingAsync(stoppingToken);

            await foreach (var campaignId in _queue.ReadAllAsync(stoppingToken))
            {
                try
                {
                    await ProcessAsync(campaignId, stoppingToken);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    _logger.LogError(ex, "Error procesando el envío {CampaignId}", campaignId);
                }
            }
        }

        private async Task ResumePendingAsync(CancellationToken ct)
        {
            try
            {
                using var scope = _scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<RunTrackDbContext>();
                var pending = await db.EmailCampaigns
                    .Where(c => c.Status == EmailCampaignStatus.Sending)
                    .Select(c => c.Id)
                    .ToListAsync(ct);
                foreach (var id in pending) await _queue.EnqueueAsync(id);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // Si la base no está disponible al arrancar, no impedimos que la API funcione.
                _logger.LogWarning(ex, "No se pudieron retomar los envíos pendientes");
            }
        }

        private async Task ProcessAsync(int campaignId, CancellationToken ct)
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<RunTrackDbContext>();
            var sender = scope.ServiceProvider.GetRequiredService<IEmailSender>();
            var composer = scope.ServiceProvider.GetRequiredService<EmailCampaignService>();
            var time = scope.ServiceProvider.GetRequiredService<TimeProvider>();

            var campaign = await db.EmailCampaigns.FirstOrDefaultAsync(c => c.Id == campaignId, ct);
            if (campaign is null || campaign.Status != EmailCampaignStatus.Sending) return;

            var pending = await db.EmailCampaignRecipients
                .Where(r => r.EmailCampaignId == campaignId && r.Status == EmailRecipientStatus.Pending)
                .OrderBy(r => r.Id)
                .ToListAsync(ct);

            foreach (var recipient in pending)
            {
                try
                {
                    await sender.SendAsync(composer.Compose(campaign.Subject, campaign.Body, recipient.Email, recipient.FullName), ct);
                    recipient.Status = EmailRecipientStatus.Sent;
                    recipient.SentAtUtc = time.GetUtcNow().UtcDateTime;
                    campaign.SentCount++;
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    recipient.Status = EmailRecipientStatus.Failed;
                    recipient.Error = ex.Message.Length > 500 ? ex.Message[..500] : ex.Message;
                    campaign.FailedCount++;
                    _logger.LogWarning("No se pudo enviar el correo del envío {CampaignId} a {Email}: {Error}",
                        campaignId, recipient.Email, ex.Message);
                }

                await db.SaveChangesAsync(ct);
                if (DelayBetweenEmails > TimeSpan.Zero) await Task.Delay(DelayBetweenEmails, ct);
            }

            campaign.Status = campaign.FailedCount == 0 ? EmailCampaignStatus.Sent
                : campaign.SentCount == 0 ? EmailCampaignStatus.Failed
                : EmailCampaignStatus.Partial;
            campaign.FinishedAtUtc = time.GetUtcNow().UtcDateTime;
            await db.SaveChangesAsync(ct);
        }
    }
}
