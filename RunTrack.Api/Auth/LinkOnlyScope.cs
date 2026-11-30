using System.Security.Claims;

namespace RunTrack.Api.Auth
{
    /// <summary>
    /// El ingreso es solo con Google (o Face ID / huella). Quien todavía no vinculó Google
    /// entra una vez con su DNI y recibe un token que solo sirve para vincularlo.
    /// </summary>
    public static class LinkOnlyScope
    {
        public const string ClaimType = "rt_scope";
        public const string Value = "link_google";
        public const string ErrorCode = "GOOGLE_LINK_REQUIRED";

        public static bool IsLinkOnly(this ClaimsPrincipal user) => user.HasClaim(ClaimType, Value);
    }

    /// <summary>Rechaza con 403 todo lo que no sea vincular Google cuando el token es de vinculación.</summary>
    public class LinkOnlyGuardMiddleware
    {
        private readonly RequestDelegate _next;

        private static readonly (string Method, string Path)[] Allowed =
        {
            ("GET", "/api/account/me"),
            ("POST", "/api/account/google"),
        };

        public LinkOnlyGuardMiddleware(RequestDelegate next) => _next = next;

        public async Task InvokeAsync(HttpContext context)
        {
            if (context.User.IsLinkOnly())
            {
                var path = context.Request.Path;
                var allowed = path.StartsWithSegments("/api/auth") || path.StartsWithSegments("/api/health") ||
                              Allowed.Any(a => HttpMethods.Equals(context.Request.Method, a.Method) &&
                                               path.Equals(a.Path, StringComparison.OrdinalIgnoreCase));
                if (!allowed)
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    await context.Response.WriteAsJsonAsync(new
                    {
                        code = LinkOnlyScope.ErrorCode,
                        message = "Vinculá tu cuenta de Google para seguir usando la app.",
                    });
                    return;
                }
            }

            await _next(context);
        }
    }
}
