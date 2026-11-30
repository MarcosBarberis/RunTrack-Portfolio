namespace RunTrack.Api.Domain.Entities
{
    /// <summary>Correo que el coach envía a un grupo de runners.</summary>
    public class EmailCampaign
    {
        public int Id { get; set; }
        public int? CoachId { get; set; }
        public string Subject { get; set; } = null!;
        public string Body { get; set; } = null!;          // texto plano; {nombre} se reemplaza por el nombre
        public string Audience { get; set; } = null!;      // EmailAudience
        public int? CategoryId { get; set; }
        public string Status { get; set; } = EmailCampaignStatus.Sending;
        public int RecipientsCount { get; set; }
        public int SentCount { get; set; }
        public int FailedCount { get; set; }
        public DateTime CreatedAtUtc { get; set; }
        public DateTime? FinishedAtUtc { get; set; }

        public List<EmailCampaignRecipient> Recipients { get; set; } = new();
    }

    public class EmailCampaignRecipient
    {
        public int Id { get; set; }
        public int EmailCampaignId { get; set; }
        public EmailCampaign EmailCampaign { get; set; } = null!;
        public int RunnerId { get; set; }
        public string FullName { get; set; } = null!;
        public string Email { get; set; } = null!;
        public string Status { get; set; } = EmailRecipientStatus.Pending;
        public string? Error { get; set; }
        public DateTime? SentAtUtc { get; set; }
    }

    public static class EmailCampaignStatus
    {
        public const string Sending = "sending";
        public const string Sent = "sent";
        public const string Partial = "partial";
        public const string Failed = "failed";
    }

    public static class EmailRecipientStatus
    {
        public const string Pending = "pending";
        public const string Sent = "sent";
        public const string Failed = "failed";
    }

    public static class EmailAudience
    {
        public const string All = "all";
        public const string Category = "category";
        public const string FeeOverdue = "fee_overdue";
        public const string FeeDueSoon = "fee_due_soon";
        public const string DocsPending = "docs_pending";
        /// <summary>Runners elegidos uno por uno.</summary>
        public const string Selected = "selected";

        public static readonly string[] Values = { All, Category, FeeOverdue, FeeDueSoon, DocsPending, Selected };
    }
}
