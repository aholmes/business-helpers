using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.Identity.Web;

namespace Stockroom.Api.Auth;

/// <summary>
/// Microsoft Entra ID (work account) sign-in for the bigfrogwestla.onmicrosoft.com tenant.
/// The page and every /api endpoint require a signed-in user. API calls without a session
/// get 401 (the page then sends the browser to /signin) instead of a redirect.
/// </summary>
public static class AuthSetup
{
    public static void AddStoreSignIn(this WebApplicationBuilder builder)
    {
        var section = builder.Configuration.GetSection("AzureAd");
        var clientId = section["ClientId"];
        if (string.IsNullOrWhiteSpace(clientId) || clientId.StartsWith("PASTE"))
            throw new InvalidOperationException(
                "Microsoft sign-in isn't configured: set AzureAd:ClientId in appsettings.json to the app registration's " +
                "Application (client) ID (see README.md).");

        builder.Services
            .AddAuthentication(OpenIdConnectDefaults.AuthenticationScheme)
            .AddMicrosoftIdentityWebApp(section);

        builder.Services.Configure<OpenIdConnectOptions>(OpenIdConnectDefaults.AuthenticationScheme, o =>
        {
            var prev = o.Events.OnRedirectToIdentityProvider;
            o.Events.OnRedirectToIdentityProvider = async ctx =>
            {
                if (ctx.Request.Path.StartsWithSegments("/api"))
                {
                    ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    ctx.HandleResponse();
                    return;
                }
                if (prev is not null) await prev(ctx);
            };
        });

        builder.Services.Configure<CookieAuthenticationOptions>(CookieAuthenticationDefaults.AuthenticationScheme, o =>
        {
            o.Cookie.Name = "stockroom.auth";
            o.ExpireTimeSpan = TimeSpan.FromDays(14);   // stay signed in on the store computer
            o.SlidingExpiration = true;
            o.Events.OnRedirectToAccessDenied = ctx => { ctx.Response.StatusCode = 403; return Task.CompletedTask; };
        });

        builder.Services.AddAuthorization(o =>
        {
            // Everything requires a signed-in user unless marked AllowAnonymous.
            o.FallbackPolicy = o.DefaultPolicy;
        });
    }

    public static void MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/signin", (string? returnUrl) =>
            Results.Challenge(new AuthenticationProperties { RedirectUri = LocalOnly(returnUrl) },
                [OpenIdConnectDefaults.AuthenticationScheme]))
           .AllowAnonymous();

        app.MapGet("/signout", () =>
            Results.SignOut(new AuthenticationProperties { RedirectUri = "/signed-out.html" },
                [CookieAuthenticationDefaults.AuthenticationScheme, OpenIdConnectDefaults.AuthenticationScheme]))
           .AllowAnonymous();

        app.MapGet("/api/me", (ClaimsPrincipal user) => new
        {
            name = user.FindFirstValue("name") ?? user.Identity?.Name ?? "",
            email = UserLabel(user),
        });
    }

    /// <summary>What the history log records for who did something: the sign-in address.</summary>
    public static string UserLabel(ClaimsPrincipal user) =>
        user.FindFirstValue("preferred_username") ?? user.FindFirstValue(ClaimTypes.Email) ?? user.Identity?.Name ?? "";

    static string LocalOnly(string? url) =>
        !string.IsNullOrEmpty(url) && url.StartsWith('/') && !url.StartsWith("//") && !url.StartsWith("/\\") ? url : "/";
}
