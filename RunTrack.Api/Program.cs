using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors.Infrastructure;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using RunTrack.Api.Auth;
using RunTrack.Api.Data;
using RunTrack.Api.Serialization;
using RunTrack.Api.Services;
using RunTrack.Api.Services.Accounts;
using RunTrack.Api.Services.Campaigns;
using RunTrack.Api.Services.Email;
using RunTrack.Api.Swagger;

namespace RunTrack.Api
{
    public class Program
    {
        public static void Main(string[] args)
        {
            var builder = WebApplication.CreateBuilder(args);

            // ---------- Servicios ----------
            builder.Services.AddControllers()
                .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new DateOnlyJsonConverter()));

            builder.Services.AddDbContext<RunTrackDbContext>(options =>
                options.UseSqlServer(
                    builder.Configuration.GetConnectionString("DefaultConnection"),
                    sql => sql.EnableRetryOnFailure(5, TimeSpan.FromSeconds(10), null)));

            builder.Services.Configure<ApiKeyOptions>(builder.Configuration.GetSection("Auth"));
            builder.Services.Configure<CoachAuthOptions>(builder.Configuration.GetSection("CoachAuth"));
            builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection("Jwt"));
            builder.Services.AddScoped<JwtService>();
            builder.Services.AddScoped<StreakService>();
            builder.Services.AddScoped<IRunnerActionsPolicy, RunnerActionsPolicy>();

            // ---------- Cuentas y correo ----------
            builder.Services.AddSingleton(TimeProvider.System);
            builder.Services.Configure<AccountOptions>(builder.Configuration.GetSection("Accounts"));
            builder.Services.Configure<MembershipOptions>(builder.Configuration.GetSection("Membership"));
            builder.Services.Configure<EmailOptions>(builder.Configuration.GetSection("Email"));
            builder.Services.AddScoped<AccountResolver>();
            builder.Services.AddScoped<AuthCodeService>();
            builder.Services.AddMemoryCache();
            builder.Services.AddScoped<RunTrack.Api.Services.Accounts.Passkeys.PasskeyService>();
            builder.Services.AddSingleton<IGoogleTokenValidator, GoogleTokenValidator>();
            builder.Services.AddHttpClient(GmailApiEmailSender.HttpClientName, c => c.Timeout = TimeSpan.FromSeconds(20));
            builder.Services.AddSingleton<GmailAccessTokenCache>();
            builder.Services.AddScoped<GmailApiEmailSender>();
            builder.Services.AddScoped<SmtpEmailSender>();
            builder.Services.AddScoped<LogEmailSender>();
            builder.Services.AddScoped<IEmailSender>(sp =>
                sp.GetRequiredService<IOptions<EmailOptions>>().Value.Provider switch
                {
                    "gmail_api" => sp.GetRequiredService<GmailApiEmailSender>(),
                    "smtp" => sp.GetRequiredService<SmtpEmailSender>(),
                    _ => sp.GetRequiredService<LogEmailSender>(),
                });

            // ---------- Correos del coach (envío en segundo plano) ----------
            builder.Services.AddScoped<EmailCampaignService>();
            builder.Services.AddSingleton<EmailCampaignQueue>();
            builder.Services.AddHostedService<EmailCampaignWorker>();

            // ---------- Autenticación JWT ----------
            // Se configura en tiempo de ejecución a partir de JwtOptions. Si la clave no está
            // configurada, la API sigue funcionando con el esquema anterior (X-Api-Key) y
            // ningún token es aceptado.
            builder.Services
                .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
                .AddJwtBearer();

            builder.Services
                .AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
                .Configure<IOptions<JwtOptions>>((options, jwtAccessor) =>
                {
                    var jwt = jwtAccessor.Value;
                    var signingKey = jwt.IsConfigured
                        ? Encoding.UTF8.GetBytes(jwt.SecretKey)
                        : RandomNumberGenerator.GetBytes(64); // sin clave real, ningún token valida

                    options.TokenValidationParameters = new TokenValidationParameters
                    {
                        ValidateIssuer = true,
                        ValidateAudience = true,
                        ValidateLifetime = true,
                        ValidateIssuerSigningKey = true,
                        ValidIssuer = jwt.Issuer,
                        ValidAudience = jwt.Audience,
                        IssuerSigningKey = new SymmetricSecurityKey(signingKey),
                        ClockSkew = TimeSpan.FromMinutes(1),
                    };

                    // Un runner dado de baja pierde el acceso aunque su token siga vigente.
                    options.Events = new JwtBearerEvents
                    {
                        OnTokenValidated = async ctx =>
                        {
                            var principal = ctx.Principal;
                            if (principal is null || !principal.IsInRole("Runner")) return;

                            var runnerId = principal.GetRunnerId();
                            if (runnerId is null)
                            {
                                ctx.Fail("Token de runner sin runner_id.");
                                return;
                            }

                            var db = ctx.HttpContext.RequestServices.GetRequiredService<RunTrackDbContext>();
                            var active = await db.Runners.AsNoTracking()
                                .Where(r => r.Id == runnerId.Value)
                                .Select(r => (bool?)r.IsActive)
                                .FirstOrDefaultAsync();

                            if (active != true)
                                ctx.Fail("RUNNER_INACTIVE");
                        }
                    };
                });

            builder.Services.AddAuthorization(options =>
            {
                options.AddPolicy("CoachOnly", p => p.RequireRole("Coach"));
                options.AddPolicy("RunnerOnly", p => p.RequireRole("Runner"));

                // Todo endpoint requiere usuario autenticado salvo que se marque [AllowAnonymous].
                options.FallbackPolicy = new AuthorizationPolicyBuilder()
                    .RequireAuthenticatedUser()
                    .Build();
            });

            builder.Services.AddAuthRateLimiting();

            // ---------- CORS ----------
            // Con Cors:AllowedOrigins configurado, solo esos orígenes pueden llamar a la API.
            // Sin configurar se mantiene el comportamiento anterior (cualquier origen).
            builder.Services.AddCors();
            builder.Services
                .AddOptions<CorsOptions>()
                .Configure<IConfiguration>((options, config) =>
                {
                    var origins = config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();
                    options.AddPolicy("Frontend", policy =>
                    {
                        if (origins.Length > 0) policy.WithOrigins(origins);
                        else policy.AllowAnyOrigin();
                        policy.AllowAnyHeader().AllowAnyMethod().WithExposedHeaders("X-Total-Count");
                    });
                });

            builder.Services.Configure<ForwardedHeadersOptions>(options =>
            {
                options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
                options.KnownNetworks.Clear();
                options.KnownProxies.Clear();
            });

            // ---------- Swagger ----------
            builder.Services.AddEndpointsApiExplorer();
            builder.Services.AddSwaggerGen(options =>
            {
                options.SwaggerDoc("v1", new OpenApiInfo { Title = "RunTrack API", Version = "v1" });

                var bearer = new OpenApiSecurityScheme
                {
                    Description = "Token JWT obtenido en /api/auth/coach-login o /api/auth/runner-login.",
                    Name = "Authorization",
                    In = ParameterLocation.Header,
                    Type = SecuritySchemeType.Http,
                    Scheme = "bearer",
                    BearerFormat = "JWT",
                    Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" },
                };
                var apiKey = new OpenApiSecurityScheme
                {
                    Description = "Esquema anterior (obsoleto, solo durante la transición).",
                    Name = "X-Api-Key",
                    In = ParameterLocation.Header,
                    Type = SecuritySchemeType.ApiKey,
                    Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "ApiKey" },
                };
                options.AddSecurityDefinition("Bearer", bearer);
                options.AddSecurityDefinition("ApiKey", apiKey);
                options.AddSecurityRequirement(new OpenApiSecurityRequirement
                {
                    { bearer, new List<string>() },
                    { apiKey, new List<string>() },
                });
                options.OperationFilter<AddRunnerUsernameHeaderOperationFilter>();
            });

            // ---------- Pipeline ----------
            var app = builder.Build();

            var startupLog = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("RunTrack.Startup");
            if (!app.Services.GetRequiredService<IOptions<JwtOptions>>().Value.IsConfigured)
                startupLog.LogWarning("Jwt:SecretKey no está configurada: los tokens JWT están deshabilitados.");
            if (app.Services.GetRequiredService<IOptions<ApiKeyOptions>>().Value.LegacyApiKeysEnabled)
                startupLog.LogWarning("Las llaves X-Api-Key siguen habilitadas (Auth:LegacyApiKeysEnabled). Desactivarlas al terminar la transición.");
            var emailProvider = app.Services.GetRequiredService<IOptions<EmailOptions>>().Value.Provider;
            if (emailProvider == "log")
                startupLog.LogWarning("El envío de correos no está configurado: los correos se escriben en el log en lugar de enviarse.");
            else
                startupLog.LogInformation("Envío de correos: {Provider}", emailProvider);
            if ((app.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>()).Length == 0)
                startupLog.LogWarning("Cors:AllowedOrigins no está configurado: la API acepta pedidos de cualquier origen.");

            app.UseForwardedHeaders();

            if (app.Environment.IsDevelopment())
            {
                app.UseSwagger();
                app.UseSwaggerUI();
                app.UseDeveloperExceptionPage();
            }

            app.UseHttpsRedirection();
            app.UseRouting();
            app.UseCors("Frontend");
            app.UseRateLimiter();
            app.UseMiddleware<ApiKeyAuthMiddleware>();
            app.UseAuthentication();
            app.UseMiddleware<LinkOnlyGuardMiddleware>();
            app.UseAuthorization();
            app.MapControllers();
            app.Run();
        }
    }
}
