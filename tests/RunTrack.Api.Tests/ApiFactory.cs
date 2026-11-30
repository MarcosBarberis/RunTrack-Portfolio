using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Services.Accounts;
using RunTrack.Api.Services.Email;

namespace RunTrack.Api.Tests;

/// <summary>
/// Levanta la API completa en memoria con una base InMemory y configuración de prueba.
/// </summary>
public class ApiFactory : WebApplicationFactory<Program>
{
    public const string CoachUser = "coach-test";
    public const string CoachPassword = "Clave-De-Prueba-123";
    public const string LegacyCoachKey = "legacy-coach-key-for-tests";
    public const string LegacyRunnerKey = "legacy-runner-key-for-tests";
    public const string ActiveDni = "30111222";
    public const string InactiveDni = "30111223";
    public const string ValidSecret = "clave-jwt-de-pruebas-con-mas-de-32-caracteres";

    private static readonly string CoachHash = BCrypt.Net.BCrypt.HashPassword(CoachPassword);

    private readonly string _dbName = $"runtrack-tests-{Guid.NewGuid()}";

    public string JwtSecret { get; init; } = ValidSecret;
    public bool LegacyEnabled { get; init; } = true;
    public int LoginRateLimit { get; init; } = 1000;
    /// <summary>Fecha de corte del ingreso solo con DNI ("yyyy-MM-dd"), o null.</summary>
    public string? DniOnlyLoginUntil { get; init; }

    /// <summary>Face ID / huella: apagado en producción, encendido para probar el código que queda.</summary>
    public bool PasskeysEnabled { get; init; } = true;

    /// <summary>False simula un servidor sin Google configurado.</summary>
    public bool GoogleEnabled { get; init; } = true;

    public CapturingEmailSender Emails { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");

        builder.ConfigureAppConfiguration((_, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = "Server=unused;Database=unused",
                ["Jwt:SecretKey"] = JwtSecret,
                ["CoachAuth:Username"] = CoachUser,
                ["CoachAuth:PasswordHash"] = CoachHash,
                ["Auth:ApiKeys:0:Key"] = LegacyCoachKey,
                ["Auth:ApiKeys:0:Role"] = "Coach",
                ["Auth:ApiKeys:1:Key"] = LegacyRunnerKey,
                ["Auth:ApiKeys:1:Role"] = "Runner",
                ["Auth:LegacyApiKeysEnabled"] = LegacyEnabled.ToString(),
                ["Auth:LoginRateLimitPerMinute"] = LoginRateLimit.ToString(),
                ["Accounts:DniOnlyLoginUntil"] = DniOnlyLoginUntil,
                ["Accounts:GoogleClientId"] = "test-client.apps.googleusercontent.com",
                ["Accounts:PasskeysEnabled"] = PasskeysEnabled.ToString(),
            });
        });

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<RunTrackDbContext>>();
            services.RemoveAll<DbContextOptions>();
            services.AddDbContext<RunTrackDbContext>(o => o.UseInMemoryDatabase(_dbName));

            services.RemoveAll<IEmailSender>();
            services.AddSingleton<IEmailSender>(Emails);
            services.RemoveAll<IGoogleTokenValidator>();
            services.AddSingleton<IGoogleTokenValidator>(new FakeGoogleValidator { Enabled = GoogleEnabled });
        });
    }

    /// <summary>Carga datos mínimos: una categoría, un runner activo y uno inactivo.</summary>
    public async Task SeedAsync()
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<RunTrackDbContext>();
        if (await db.Runners.AnyAsync()) return;

        var category = new Category { Name = "Intermedio", IsActive = true };
        db.Categories.Add(category);
        db.Runners.Add(new Runner { FullName = "Runner Activo", Age = 30, Dni = ActiveDni, Category = category, IsActive = true });
        db.Runners.Add(new Runner { FullName = "Runner Inactivo", Age = 30, Dni = InactiveDni, Category = category, IsActive = false });
        await db.SaveChangesAsync();
    }

    /// <summary>Ejecuta código contra la base de la prueba.</summary>
    public async Task WithDbAsync(Func<RunTrackDbContext, Task> action)
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<RunTrackDbContext>();
        await action(db);
        await db.SaveChangesAsync();
    }

    /// <summary>
    /// Token completo de un runner: entra con DNI (token de vinculación) y vincula un Google de prueba,
    /// igual que la primera vez en la app.
    /// </summary>
    public static async Task<string> RunnerTokenAsync(HttpClient c, string dni = ActiveDni)
    {
        var login = await c.PostAsJsonAsync("/api/auth/runner-login", new { dni });
        login.EnsureSuccessStatusCode();
        var linkToken = System.Text.Json.JsonDocument.Parse(await login.Content.ReadAsStringAsync()).RootElement.GetProperty("token").GetString();

        var link = new HttpRequestMessage(HttpMethod.Post, "/api/account/google")
        {
            Content = JsonContent.Create(new { credential = FakeGoogleValidator.Token($"sub-{dni}", $"{dni}@runner.test") }),
        };
        link.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", linkToken);
        var res = await c.SendAsync(link);
        res.EnsureSuccessStatusCode();
        return System.Text.Json.JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement.GetProperty("token").GetString()!;
    }

    public async Task SetRunnerActiveAsync(string dni, bool active)
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<RunTrackDbContext>();
        var runner = await db.Runners.FirstAsync(r => r.Dni == dni);
        runner.IsActive = active;
        await db.SaveChangesAsync();
    }
}

/// <summary>Guarda los correos en memoria para que las pruebas lean los códigos.</summary>
public class CapturingEmailSender : IEmailSender
{
    public List<EmailMessage> Sent { get; } = new();

    /// <summary>Correos a los que se simula un error de envío.</summary>
    public HashSet<string> FailFor { get; } = new();

    public Task SendAsync(EmailMessage message, CancellationToken ct = default)
    {
        if (FailFor.Contains(message.ToAddress)) throw new InvalidOperationException("SMTP simulado: rechazado");
        lock (Sent) Sent.Add(message);
        return Task.CompletedTask;
    }

    /// <summary>Último código de 6 dígitos enviado a ese correo.</summary>
    public string LastCodeFor(string email)
    {
        lock (Sent)
        {
            var msg = Sent.Last(m => m.ToAddress == email);
            return System.Text.RegularExpressions.Regex.Match(msg.TextBody, @"\b\d{6}\b").Value;
        }
    }
}

/// <summary>Valida tokens de prueba con formato "google|{sub}|{email}".</summary>
public class FakeGoogleValidator : IGoogleTokenValidator
{
    public bool Enabled { get; init; } = true;
    public bool IsEnabled => Enabled;

    public Task<GoogleIdentity?> ValidateAsync(string? idToken)
    {
        var parts = (idToken ?? "").Split('|');
        return Task.FromResult(parts is ["google", var sub, var email]
            ? new GoogleIdentity(sub, email, true, "Usuario Google")
            : null);
    }

    public static string Token(string sub, string email) => $"google|{sub}|{email}";
}
