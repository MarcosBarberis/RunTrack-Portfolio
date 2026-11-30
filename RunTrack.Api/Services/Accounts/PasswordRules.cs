namespace RunTrack.Api.Services.Accounts
{
    /// <summary>
    /// Requisitos mínimos de contraseña. El frontend muestra los mismos en pantalla
    /// (src/utils/passwordRules.ts); este es el control que vale.
    /// </summary>
    public static class PasswordRules
    {
        public const int MaxLength = 128;

        private static readonly HashSet<string> Common = new(StringComparer.OrdinalIgnoreCase)
        {
            "Password1", "Password123", "Passw0rd", "Qwerty123", "Qwerty1234", "Abc12345", "Abcd1234",
            "Aa123456", "Aa12345678", "Contraseña1", "Contrasena1", "Contraseña123", "Contrasena123",
            "Running1", "Running123", "Runner123", "Afrunning1", "Afrunning123", "AfRunning2026",
            "Argentina1", "Argentina123", "Boca1234", "River1234", "Welcome1", "Bienvenido1",
        };

        /// <summary>
        /// Devuelve un mensaje si la contraseña no cumple los requisitos, o null si está bien.
        /// <paramref name="personal"/>: datos que no puede contener (DNI, correo).
        /// </summary>
        public static string? Validate(string? password, int minLength, params string?[] personal)
        {
            if (string.IsNullOrEmpty(password) || password.Length < minLength)
                return $"La contraseña tiene que tener al menos {minLength} caracteres.";
            if (password.Length > MaxLength)
                return $"La contraseña puede tener hasta {MaxLength} caracteres.";
            if (password.Trim().Length != password.Length)
                return "La contraseña no puede empezar ni terminar con espacios.";
            if (!password.Any(char.IsUpper))
                return "La contraseña tiene que tener al menos una letra mayúscula.";
            if (!password.Any(char.IsLower))
                return "La contraseña tiene que tener al menos una letra minúscula.";
            if (!password.Any(char.IsDigit))
                return "La contraseña tiene que tener al menos un número.";
            if (Common.Contains(password))
                return "Esa contraseña es muy común. Elegí otra.";

            foreach (var value in personal)
            {
                foreach (var piece in PersonalPieces(value))
                {
                    if (password.Contains(piece, StringComparison.OrdinalIgnoreCase))
                        return "La contraseña no puede contener tu DNI ni tu correo.";
                }
            }
            return null;
        }

        /// <summary>Partes de un dato personal a evitar: el valor y, si es un correo, lo que va antes de la @.</summary>
        private static IEnumerable<string> PersonalPieces(string? value)
        {
            var v = value?.Trim();
            if (string.IsNullOrEmpty(v)) yield break;
            if (v.Length >= 4) yield return v;
            var at = v.IndexOf('@');
            if (at >= 4) yield return v[..at];
        }
    }
}
