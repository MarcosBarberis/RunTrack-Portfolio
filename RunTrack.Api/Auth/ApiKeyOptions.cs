namespace RunTrack.Api.Auth
{
    /// <summary>
    /// Llaves fijas del esquema de autenticación anterior (header X-Api-Key).
    /// Se mantienen solo durante la transición a JWT y se apagan con
    /// Auth:LegacyApiKeysEnabled = false.
    /// </summary>
    public class ApiKeyOptions
    {
        public List<ApiKeyEntry> ApiKeys { get; set; } = new();

        /// <summary>Si es false, la API ignora el header X-Api-Key y solo acepta tokens JWT.</summary>
        public bool LegacyApiKeysEnabled { get; set; } = true;

        /// <summary>Intentos de login permitidos por IP y por minuto.</summary>
        public int LoginRateLimitPerMinute { get; set; } = 10;

        public string? CoachKey =>
            ApiKeys.FirstOrDefault(k => !string.IsNullOrEmpty(k.Key) &&
                                        string.Equals(k.Role, "Coach", StringComparison.OrdinalIgnoreCase))?.Key;
    }

    public class ApiKeyEntry
    {
        public string Key { get; set; } = null!;
        public string Role { get; set; } = null!;
        public int? RunnerId { get; set; } // solo para Runner
    }
}
