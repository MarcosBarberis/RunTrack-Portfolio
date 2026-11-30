using System.Net.Mail;

namespace RunTrack.Api.Services.Accounts
{
    public static class EmailAddress
    {
        /// <summary>Normaliza (minúsculas, sin espacios) y valida. Devuelve null si no es válido.</summary>
        public static string? Normalize(string? input)
        {
            var value = (input ?? "").Trim().ToLowerInvariant();
            if (value.Length is < 5 or > 256 || !value.Contains('@')) return null;
            try
            {
                var parsed = new MailAddress(value);
                return parsed.Address == value && value.Split('@')[1].Contains('.') ? value : null;
            }
            catch (FormatException)
            {
                return null;
            }
        }
    }
}
