namespace RunTrack.Api.Domain.Entities
{
    /// <summary>
    /// Código de un solo uso enviado por correo (verificar correo o recuperar contraseña).
    /// Se guarda solo el hash del código.
    /// </summary>
    public class AuthCode
    {
        public int Id { get; set; }
        public string Purpose { get; set; } = null!;   // AuthCodePurpose
        public string Email { get; set; } = null!;
        public int? RunnerId { get; set; }
        public int? CoachId { get; set; }
        public string CodeHash { get; set; } = null!;
        public int Attempts { get; set; }
        public DateTime CreatedAtUtc { get; set; }
        public DateTime ExpiresAtUtc { get; set; }
        public DateTime? ConsumedAtUtc { get; set; }
    }

    public static class AuthCodePurpose
    {
        public const string VerifyEmail = "verify_email";
        public const string ResetPassword = "reset_password";
    }
}
