using System.Buffers.Binary;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using RunTrack.Api.Services.Accounts.Passkeys;

namespace RunTrack.Api.Tests;

/// <summary>Simula el Face ID / huella de un celular (autenticador WebAuthn con clave P-256).</summary>
public sealed class FakeAuthenticator : IDisposable
{
    private readonly ECDsa _key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly byte[] _credentialId = RandomNumberGenerator.GetBytes(16);
    private byte[] _userHandle = Array.Empty<byte>();
    private uint _counter;

    public string Origin { get; init; } = "https://afrunning.vercel.app";
    public bool UserVerified { get; init; } = true;
    public string CredentialId => WebAuthn.ToBase64Url(_credentialId);

    private static string B64(byte[] b) => WebAuthn.ToBase64Url(b);

    private byte[] AuthData(string rpId, bool attested)
    {
        var flags = (byte)(0x01 | (UserVerified ? 0x04 : 0) | (attested ? 0x40 : 0));
        var data = new List<byte>(SHA256.HashData(Encoding.UTF8.GetBytes(rpId))) { flags };
        var counter = new byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(counter, _counter);
        data.AddRange(counter);
        if (attested)
        {
            data.AddRange(new byte[16]); // aaguid
            data.Add(0);
            data.Add((byte)_credentialId.Length);
            data.AddRange(_credentialId);
            data.Add(0xa0); // clave COSE (no se usa: el servidor toma la SPKI)
        }
        return data.ToArray();
    }

    private byte[] ClientData(string type, string challenge) =>
        Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { type, challenge, origin = Origin, crossOrigin = false }));

    /// <summary>Respuesta de navigator.credentials.create() en el formato de @simplewebauthn/browser.</summary>
    public object Register(JsonElement options)
    {
        _userHandle = WebAuthn.FromBase64Url(options.GetProperty("user").GetProperty("id").GetString());
        var authData = AuthData(options.GetProperty("rp").GetProperty("id").GetString()!, attested: true);
        return new
        {
            id = CredentialId,
            rawId = CredentialId,
            type = "public-key",
            response = new
            {
                clientDataJSON = B64(ClientData("webauthn.create", options.GetProperty("challenge").GetString()!)),
                attestationObject = "o2NmbXRkbm9uZWdhdHRTdG10oGhhdXRoRGF0YUA", // no se usa
                authenticatorData = B64(authData),
                publicKey = B64(_key.ExportSubjectPublicKeyInfo()),
                publicKeyAlgorithm = -7,
                transports = new[] { "internal" },
            },
            clientExtensionResults = new { },
            authenticatorAttachment = "platform",
        };
    }

    /// <summary>Respuesta de navigator.credentials.get().</summary>
    public object SignIn(JsonElement options)
    {
        _counter++;
        var authData = AuthData(options.GetProperty("rpId").GetString()!, attested: false);
        var clientData = ClientData("webauthn.get", options.GetProperty("challenge").GetString()!);
        var signature = _key.SignData(authData.Concat(SHA256.HashData(clientData)).ToArray(),
            HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
        return new
        {
            id = CredentialId,
            rawId = CredentialId,
            type = "public-key",
            response = new
            {
                clientDataJSON = B64(clientData),
                authenticatorData = B64(authData),
                signature = B64(signature),
                userHandle = B64(_userHandle),
            },
            clientExtensionResults = new { },
        };
    }

    public void Dispose() => _key.Dispose();
}

public class PasskeyTests
{
    private static async Task<JsonElement> Json(HttpResponseMessage res) =>
        JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement;

    private static HttpRequestMessage Req(HttpMethod method, string url, string? token, object? body = null)
    {
        var req = new HttpRequestMessage(method, url);
        if (token is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null) req.Content = JsonContent.Create(body);
        return req;
    }

    private static async Task<(ApiFactory f, HttpClient c)> CreateAsync()
    {
        var f = new ApiFactory();
        await f.SeedAsync();
        return (f, f.CreateClient());
    }

    private static async Task<HttpResponseMessage> RegisterAsync(HttpClient c, string token, FakeAuthenticator device, string name = "iPhone")
    {
        var options = await Json(await c.SendAsync(Req(HttpMethod.Post, "/api/account/passkeys/options", token)));
        return await c.SendAsync(Req(HttpMethod.Post, "/api/account/passkeys", token, new { credential = device.Register(options), name }));
    }

    private static async Task<HttpResponseMessage> SignInAsync(HttpClient c, FakeAuthenticator device)
    {
        var start = await Json(await c.PostAsync("/api/auth/passkey/options", null));
        var requestId = start.GetProperty("requestId").GetString();
        return await c.PostAsJsonAsync("/api/auth/passkey", new { requestId, credential = device.SignIn(start.GetProperty("options")) });
    }

    [Fact]
    public async Task El_runner_activa_Face_ID_y_luego_entra_con_un_toque()
    {
        var (_, c) = await CreateAsync();
        var token = await ApiFactory.RunnerTokenAsync(c);
        using var phone = new FakeAuthenticator();

        var options = await Json(await c.SendAsync(Req(HttpMethod.Post, "/api/account/passkeys/options", token)));
        Assert.Equal("afrunning.vercel.app", options.GetProperty("rp").GetProperty("id").GetString());
        Assert.Equal("required", options.GetProperty("authenticatorSelection").GetProperty("userVerification").GetString());

        var added = await c.SendAsync(Req(HttpMethod.Post, "/api/account/passkeys", token, new { credential = phone.Register(options), name = "iPhone" }));
        Assert.Equal(HttpStatusCode.OK, added.StatusCode);

        var list = (await Json(await c.SendAsync(Req(HttpMethod.Get, "/api/account/passkeys", token)))).EnumerateArray().ToList();
        Assert.Equal("iPhone", Assert.Single(list).GetProperty("name").GetString());

        // Mismo dispositivo otra vez: el navegador lo excluye y el servidor lo rechaza.
        var again = await Json(await c.SendAsync(Req(HttpMethod.Post, "/api/account/passkeys/options", token)));
        Assert.Equal(phone.CredentialId, again.GetProperty("excludeCredentials")[0].GetProperty("id").GetString());

        var login = await SignInAsync(c, phone);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var body = await Json(login);
        Assert.Equal("Runner", body.GetProperty("role").GetString());
        Assert.False(body.GetProperty("linkOnly").GetBoolean());
        var newToken = body.GetProperty("token").GetString();
        Assert.Equal(HttpStatusCode.OK, (await c.SendAsync(Req(HttpMethod.Get, "/api/runners/me", newToken))).StatusCode);

        // Un segundo ingreso también funciona (el contador sube).
        Assert.Equal(HttpStatusCode.OK, (await SignInAsync(c, phone)).StatusCode);
    }

    [Fact]
    public async Task El_coach_tambien_puede_usar_Face_ID()
    {
        var (_, c) = await CreateAsync();
        var login = await c.PostAsJsonAsync("/api/auth/coach-login", new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword });
        var token = (await Json(login)).GetProperty("token").GetString()!;
        using var laptop = new FakeAuthenticator();

        Assert.Equal(HttpStatusCode.OK, (await RegisterAsync(c, token, laptop, "Mac")).StatusCode);
        var res = await Json(await SignInAsync(c, laptop));
        Assert.Equal("Coach", res.GetProperty("role").GetString());
        Assert.Equal(HttpStatusCode.OK, (await c.SendAsync(Req(HttpMethod.Get, "/api/runners", res.GetProperty("token").GetString()))).StatusCode);
    }

    [Fact]
    public async Task Se_rechaza_otro_sitio_sin_desbloqueo_o_un_desafio_reusado()
    {
        var (_, c) = await CreateAsync();
        var token = await ApiFactory.RunnerTokenAsync(c);

        using var phishing = new FakeAuthenticator { Origin = "https://afrunning-login.com" };
        Assert.Equal(HttpStatusCode.BadRequest, (await RegisterAsync(c, token, phishing)).StatusCode);

        using var noUnlock = new FakeAuthenticator { UserVerified = false };
        Assert.Equal(HttpStatusCode.BadRequest, (await RegisterAsync(c, token, noUnlock)).StatusCode);

        using var phone = new FakeAuthenticator();
        Assert.Equal(HttpStatusCode.OK, (await RegisterAsync(c, token, phone)).StatusCode);

        var start = await Json(await c.PostAsync("/api/auth/passkey/options", null));
        var payload = new { requestId = start.GetProperty("requestId").GetString(), credential = phone.SignIn(start.GetProperty("options")) };
        Assert.Equal(HttpStatusCode.OK, (await c.PostAsJsonAsync("/api/auth/passkey", payload)).StatusCode);
        var replay = await c.PostAsJsonAsync("/api/auth/passkey", payload);
        Assert.Equal(HttpStatusCode.Unauthorized, replay.StatusCode);
        Assert.Equal("PASSKEY_INVALID", (await Json(replay)).GetProperty("code").GetString());

        using var unknown = new FakeAuthenticator();
        unknown.Register(await Json(await c.SendAsync(Req(HttpMethod.Post, "/api/account/passkeys/options", token)))); // nunca se guarda
        Assert.Equal(HttpStatusCode.Unauthorized, (await SignInAsync(c, unknown)).StatusCode);
    }

    [Fact]
    public async Task Quitar_el_dispositivo_impide_entrar_con_el()
    {
        var (_, c) = await CreateAsync();
        var token = await ApiFactory.RunnerTokenAsync(c);
        using var phone = new FakeAuthenticator();
        var added = await Json(await RegisterAsync(c, token, phone));

        var del = await c.SendAsync(Req(HttpMethod.Delete, $"/api/account/passkeys/{added.GetProperty("id").GetInt32()}", token));
        Assert.Equal(HttpStatusCode.NoContent, del.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SignInAsync(c, phone)).StatusCode);
    }

    [Fact]
    public async Task Un_runner_dado_de_baja_no_entra_con_Face_ID()
    {
        var (f, c) = await CreateAsync();
        var token = await ApiFactory.RunnerTokenAsync(c);
        using var phone = new FakeAuthenticator();
        await RegisterAsync(c, token, phone);

        await f.SetRunnerActiveAsync(ApiFactory.ActiveDni, false);
        Assert.Equal(HttpStatusCode.Forbidden, (await SignInAsync(c, phone)).StatusCode);
    }

    [Fact]
    public async Task Apagado_por_configuracion_no_se_puede_activar_ni_entrar()
    {
        var f = new ApiFactory { PasskeysEnabled = false };
        await f.SeedAsync();
        var c = f.CreateClient();
        var token = await ApiFactory.RunnerTokenAsync(c);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await c.SendAsync(Req(HttpMethod.Post, "/api/account/passkeys/options", token))).StatusCode);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await c.PostAsync("/api/auth/passkey/options", null)).StatusCode);
        var credential = new { id = "a", rawId = "a", type = "public-key", response = new { clientDataJSON = "a", authenticatorData = "a", signature = "a" } };
        Assert.Equal(HttpStatusCode.ServiceUnavailable,
            (await c.PostAsJsonAsync("/api/auth/passkey", new { requestId = "x", credential })).StatusCode);
    }
}
