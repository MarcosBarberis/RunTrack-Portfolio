namespace RunTrack.Api.Services.Accounts
{
    /// <summary>Configuración de cuentas (sección "Accounts").</summary>
    public class AccountOptions
    {
        /// <summary>
        /// Último día en que un runner que ya tiene contraseña puede entrar solo con su DNI.
        /// Vacío = el ingreso con DNI sigue habilitado para todos.
        /// Los runners que todavía no crearon su cuenta pueden seguir entrando con DNI,
        /// pero después de esta fecha la app los obliga a completarla.
        /// </summary>
        public DateTime? DniOnlyLoginUntil { get; set; }

        /// <summary>ID de cliente OAuth de Google ("...apps.googleusercontent.com"). Vacío = Google deshabilitado.</summary>
        public string GoogleClientId { get; set; } = "";

        public int CodeValidityMinutes { get; set; } = 15;
        public int MaxCodeAttempts { get; set; } = 5;
        public int MinPasswordLength { get; set; } = 8;

        /// <summary>
        /// Ingreso con Face ID / huella (WebAuthn). Apagado: la app ingresa solo con Google.
        /// </summary>
        public bool PasskeysEnabled { get; set; }

        /// <summary>
        /// Dominio de la app para Face ID / huella (WebAuthn). Vacío = el de Email:AppUrl.
        /// Las credenciales quedan atadas a este dominio: cambiarlo invalida las existentes.
        /// </summary>
        public string PasskeyRpId { get; set; } = "";

        /// <summary>Orígenes desde los que se acepta Face ID / huella. Vacío = el de Email:AppUrl.</summary>
        public string[] PasskeyOrigins { get; set; } = Array.Empty<string>();

        public bool IsDniOnlyLoginOpen(DateTime utcNow) =>
            DniOnlyLoginUntil is null || utcNow.Date <= DniOnlyLoginUntil.Value.Date;
    }
}
