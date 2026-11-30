namespace RunTrack.Api.Domain.Entities
{
    /// <summary>
    /// Cuenta de coach. Antes el coach existía solo en configuración (CoachAuth);
    /// al iniciar sesión con esas credenciales se crea su fila y desde ahí puede
    /// cargar correo, contraseña propia y vincular Google.
    /// </summary>
    public class Coach
    {
        public int Id { get; set; }
        public string FullName { get; set; } = null!;
        public bool IsActive { get; set; } = true;
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

        /// <summary>Usuario del login anterior (CoachAuth:Username), para vincular la cuenta.</summary>
        public string? LegacyUsername { get; set; }

        public string? Email { get; set; }
        public DateTime? EmailVerifiedAtUtc { get; set; }
        public string? PasswordHash { get; set; }
        public string? GoogleSubject { get; set; }
        public DateTime? LastLoginAtUtc { get; set; }
    }
}
