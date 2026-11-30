using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text.Json;

namespace RunTrack.Api.Services.Accounts.Passkeys
{
    /// <summary>
    /// Verificación de WebAuthn (Face ID / huella / bloqueo de pantalla) sin librerías externas.
    /// Se pide attestation "none": no importa qué marca de dispositivo es, solo que la persona
    /// lo desbloqueó (user verification) y que la firma corresponde a la clave registrada.
    /// </summary>
    public static class WebAuthn
    {
        public const int ES256 = -7;
        public const int RS256 = -257;

        private const byte FlagUserPresent = 0x01;
        private const byte FlagUserVerified = 0x04;
        private const byte FlagAttestedData = 0x40;

        public sealed class WebAuthnException : Exception
        {
            public WebAuthnException(string message) : base(message) { }
        }

        public sealed record Expected(byte[] Challenge, string RpId, IReadOnlyCollection<string> Origins);

        public sealed record NewCredential(byte[] CredentialId, byte[] PublicKeySpki, int Algorithm, uint SignCount);

        // ------------------------------------------------------------------ base64url

        public static string ToBase64Url(byte[] data) =>
            Convert.ToBase64String(data).TrimEnd('=').Replace('+', '-').Replace('/', '_');

        public static byte[] FromBase64Url(string? value)
        {
            if (string.IsNullOrEmpty(value)) throw new WebAuthnException("Falta un dato de la credencial.");
            var s = value.Replace('-', '+').Replace('_', '/');
            s = s.PadRight(s.Length + (4 - s.Length % 4) % 4, '=');
            try
            {
                return Convert.FromBase64String(s);
            }
            catch (FormatException)
            {
                throw new WebAuthnException("La credencial tiene un formato inválido.");
            }
        }

        // ------------------------------------------------------------------ alta

        /// <summary>
        /// Verifica la respuesta de navigator.credentials.create(). Usa la clave pública que
        /// expone el navegador (getPublicKey(), en formato SPKI) y los datos del autenticador.
        /// </summary>
        public static NewCredential VerifyRegistration(
            Expected expected, string rawIdB64, string clientDataB64, string authenticatorDataB64,
            string publicKeyB64, int algorithm)
        {
            var rawId = FromBase64Url(rawIdB64);
            CheckClientData(FromBase64Url(clientDataB64), "webauthn.create", expected);

            var authData = FromBase64Url(authenticatorDataB64);
            var (flags, signCount) = CheckAuthenticatorData(authData, expected.RpId);
            if ((flags & FlagAttestedData) == 0 || authData.Length < 55)
                throw new WebAuthnException("El dispositivo no devolvió la credencial nueva.");

            var idLength = BinaryPrimitives.ReadUInt16BigEndian(authData.AsSpan(53, 2));
            if (authData.Length < 55 + idLength || !authData.AsSpan(55, idLength).SequenceEqual(rawId))
                throw new WebAuthnException("La credencial no coincide con la del dispositivo.");

            if (algorithm is not (ES256 or RS256))
                throw new WebAuthnException("Este dispositivo usa un tipo de clave no compatible.");

            var spki = FromBase64Url(publicKeyB64);
            using (LoadKey(spki, algorithm)) { } // valida que la clave se pueda leer

            return new NewCredential(rawId, spki, algorithm, signCount);
        }

        // ------------------------------------------------------------------ ingreso

        /// <summary>Verifica la respuesta de navigator.credentials.get(). Devuelve el nuevo contador.</summary>
        public static uint VerifyAssertion(
            Expected expected, string clientDataB64, string authenticatorDataB64, string signatureB64,
            byte[] publicKeySpki, int algorithm, uint storedSignCount)
        {
            var clientData = FromBase64Url(clientDataB64);
            CheckClientData(clientData, "webauthn.get", expected);

            var authData = FromBase64Url(authenticatorDataB64);
            var (_, signCount) = CheckAuthenticatorData(authData, expected.RpId);

            var signed = new byte[authData.Length + 32];
            authData.CopyTo(signed, 0);
            SHA256.HashData(clientData).CopyTo(signed, authData.Length);

            var signature = FromBase64Url(signatureB64);
            if (!VerifySignature(publicKeySpki, algorithm, signed, signature))
                throw new WebAuthnException("La firma del dispositivo no es válida.");

            // Algunos dispositivos (por ejemplo los de Apple) siempre informan 0.
            if ((signCount != 0 || storedSignCount != 0) && signCount <= storedSignCount)
                throw new WebAuthnException("Esta credencial parece copiada. Volvé a activarla desde Mi cuenta.");

            return signCount;
        }

        // ------------------------------------------------------------------ helpers

        private static void CheckClientData(byte[] clientDataJson, string type, Expected expected)
        {
            string? actualType, challenge, origin;
            try
            {
                using var doc = JsonDocument.Parse(clientDataJson);
                var root = doc.RootElement;
                actualType = root.TryGetProperty("type", out var t) ? t.GetString() : null;
                challenge = root.TryGetProperty("challenge", out var c) ? c.GetString() : null;
                origin = root.TryGetProperty("origin", out var o) ? o.GetString() : null;
            }
            catch (JsonException)
            {
                throw new WebAuthnException("La respuesta del dispositivo es inválida.");
            }

            if (actualType != type)
                throw new WebAuthnException("La respuesta del dispositivo no corresponde a esta operación.");
            if (challenge is null || !CryptographicOperations.FixedTimeEquals(FromBase64Url(challenge), expected.Challenge))
                throw new WebAuthnException("La solicitud venció. Probá de nuevo.");
            if (origin is null || !expected.Origins.Contains(origin, StringComparer.OrdinalIgnoreCase))
                throw new WebAuthnException("La solicitud no viene de la app.");
        }

        private static (byte Flags, uint SignCount) CheckAuthenticatorData(byte[] authData, string rpId)
        {
            if (authData.Length < 37) throw new WebAuthnException("La respuesta del dispositivo es inválida.");

            var rpHash = SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(rpId));
            if (!authData.AsSpan(0, 32).SequenceEqual(rpHash))
                throw new WebAuthnException("La credencial no es de esta app.");

            var flags = authData[32];
            if ((flags & FlagUserPresent) == 0 || (flags & FlagUserVerified) == 0)
                throw new WebAuthnException("Hace falta desbloquear con Face ID, huella o el PIN del dispositivo.");

            return (flags, BinaryPrimitives.ReadUInt32BigEndian(authData.AsSpan(33, 4)));
        }

        private static AsymmetricAlgorithm LoadKey(byte[] spki, int algorithm)
        {
            try
            {
                if (algorithm == ES256)
                {
                    var ec = ECDsa.Create();
                    ec.ImportSubjectPublicKeyInfo(spki, out _);
                    return ec;
                }
                var rsa = RSA.Create();
                rsa.ImportSubjectPublicKeyInfo(spki, out _);
                return rsa;
            }
            catch (CryptographicException)
            {
                throw new WebAuthnException("No se pudo leer la clave del dispositivo.");
            }
        }

        private static bool VerifySignature(byte[] spki, int algorithm, byte[] data, byte[] signature)
        {
            using var key = LoadKey(spki, algorithm);
            try
            {
                return key switch
                {
                    // WebAuthn entrega las firmas ES256 en formato DER.
                    ECDsa ec => ec.VerifyData(data, signature, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence),
                    RSA rsa => rsa.VerifyData(data, signature, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1),
                    _ => false,
                };
            }
            catch (CryptographicException)
            {
                return false;
            }
        }
    }
}
