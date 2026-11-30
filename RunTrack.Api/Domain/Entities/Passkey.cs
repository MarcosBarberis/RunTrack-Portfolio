namespace RunTrack.Api.Domain.Entities
{
    /// <summary>
    /// Ingreso con Face ID / huella / bloqueo de pantalla (WebAuthn) en un dispositivo.
    /// Pertenece a un runner o a un coach. Solo se guarda la clave pública.
    /// </summary>
    public class Passkey
    {
        public int Id { get; set; }
        public int? RunnerId { get; set; }
        public int? CoachId { get; set; }

        /// <summary>Id de la credencial en base64url (para buscarla al ingresar).</summary>
        public string CredentialId { get; set; } = null!;
        public byte[] PublicKey { get; set; } = null!;   // SubjectPublicKeyInfo (DER)
        public int Algorithm { get; set; }               // -7 (ES256) o -257 (RS256)
        public long SignCount { get; set; }

        /// <summary>Nombre del dispositivo para mostrar ("iPhone", "Android"...).</summary>
        public string Name { get; set; } = null!;
        public DateTime CreatedAtUtc { get; set; }
        public DateTime? LastUsedAtUtc { get; set; }
    }
}
