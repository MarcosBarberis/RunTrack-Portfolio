using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using System.Security.Claims;
using RunTrack.Api.Data;

namespace RunTrack.Api.Auth
{
    /// <summary>
    /// Autenticación anterior por llave fija (X-Api-Key). OBSOLETA: se mantiene solo para que
    /// los navegadores con el frontend viejo sigan funcionando mientras se despliega el nuevo.
    /// Apagar con Auth:LegacyApiKeysEnabled = false.
    /// </summary>
    public class ApiKeyAuthMiddleware
    {
        private const string HeaderName = "X-Api-Key";
        private readonly RequestDelegate _next;

        public ApiKeyAuthMiddleware(RequestDelegate next)
        {
            _next = next;
        }

        public async Task Invoke(HttpContext context, IOptions<ApiKeyOptions> options, RunTrackDbContext db)
        {
            if (HttpMethods.IsOptions(context.Request.Method))
            {
                await _next(context);
                return;
            }
            // Transición a JWT: con el esquema viejo apagado, el header se ignora.
            if (!options.Value.LegacyApiKeysEnabled)
            {
                await _next(context);
                return;
            }

            // Si el cliente ya manda un token JWT, lo valida el middleware de autenticación.
            if (context.Request.Headers.ContainsKey("Authorization"))
            {
                await _next(context);
                return;
            }

            // Si no mandan key, seguimos: los endpoints decidirán si la requieren o no.
            if (!context.Request.Headers.TryGetValue(HeaderName, out var apiKeyValues))
            {
                await _next(context);
                return;
            }

            var apiKey = apiKeyValues.ToString();
            // Se ignoran entradas incompletas (sin llave o sin rol) para no fallar con un error 500.
            var match = options.Value.ApiKeys.FirstOrDefault(k =>
                !string.IsNullOrEmpty(k.Key) && !string.IsNullOrEmpty(k.Role) && k.Key == apiKey);

            if (match is null)
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                await context.Response.WriteAsync("Invalid API Key.");
                return;
            }

            var claims = new List<Claim>
            {
                new Claim(ClaimTypes.Role, match.Role),
                new Claim("api_key", match.Key),
                new Claim("role", match.Role.ToLowerInvariant()) // por si tus helpers usan "role"
            };

            // ✅ Runner: resolver SIEMPRE por DNI (header)
            if (string.Equals(match.Role, "Runner", StringComparison.OrdinalIgnoreCase))
            {
                var dni = context.Request.Headers["X-Runner-Username"].ToString()?.Trim();

                if (string.IsNullOrWhiteSpace(dni))
                {
                    context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    await context.Response.WriteAsync("Missing X-Runner-Username.");
                    return;
                }

                var runner = await db.Runners
                    .AsNoTracking()
                    .FirstOrDefaultAsync(r => r.Dni != null && r.Dni == dni);

                if (runner is null)
                {
                    context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    await context.Response.WriteAsync("Runner not found for provided DNI.");
                    return;
                }

                // ✅ BLOQUEO por soft delete
                if (!runner.IsActive) // o runner.DeletedAt != null según tu modelo
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    await context.Response.WriteAsync("Runner fuera de actividad, contactarse con su profesor para más info.");
                    return;
                }

                claims.Add(new Claim("runner_id", runner.Id.ToString()));
                claims.Add(new Claim("runner_dni", dni));
            }
            else
            {
                // Coach u otros roles: si tenés RunnerId fijo en config, podés mantenerlo
                if (match.RunnerId is not null)
                    claims.Add(new Claim("runner_id", match.RunnerId.Value.ToString()));
            }

            context.User = new ClaimsPrincipal(new ClaimsIdentity(claims, "ApiKey"));

            // Registro para saber cuándo nadie usa ya el esquema anterior y se puede apagar.
            context.RequestServices.GetRequiredService<ILoggerFactory>()
                .CreateLogger("RunTrack.LegacyApiKey")
                .LogInformation("Llave X-Api-Key (esquema anterior) usada: rol {Role}, {Method} {Path}",
                    match.Role, context.Request.Method, context.Request.Path);

            await _next(context);
        }
    }
}