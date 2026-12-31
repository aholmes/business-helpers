using Microsoft.EntityFrameworkCore;
using Stockroom.Api.Api;
using Stockroom.Api.Auth;
using Stockroom.Api.Data;

var builder = WebApplication.CreateBuilder(args);

// SQLite file lives next to the app unless ConnectionStrings:Stockroom says otherwise.
var conn = builder.Configuration.GetConnectionString("Stockroom") ?? "Data Source=stockroom.db";
builder.Services.AddDbContext<StockDb>(o => o.UseSqlite(conn));
builder.Services.AddProblemDetails();
builder.AddStoreSignIn();   // Microsoft work-account sign-in (Auth/AuthSetup.cs)

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<StockDb>();
    await Schema.EnsureAsync(db);
    await Seed.RunAsync(db, Path.Combine(app.Environment.ContentRootPath, "Data", "seed.json"), app.Logger);
    // Store every item under its brand's main name (B+C → Bella+Canvas), including items saved before an alias existed.
    var renamed = await BrandNames.ApplyAsync(db);
    if (renamed > 0) app.Logger.LogInformation("Renamed the brand on {Count} items to their main brand names.", renamed);
}

app.UseExceptionHandler();
app.UseHttpsRedirection();
app.UseAuthentication();

// The pages need a signed-in user; their css/js/images and the signed-out page don't hold data,
// so static files are served before authorization (all data comes from the protected /api).
app.Use(async (ctx, next) =>
{
    var p = ctx.Request.Path.Value ?? "/";
    var isPage = p == "/" || (p.EndsWith(".html", StringComparison.OrdinalIgnoreCase)
                              && !p.Equals("/signed-out.html", StringComparison.OrdinalIgnoreCase));
    if (isPage && ctx.User.Identity?.IsAuthenticated != true)
    {
        ctx.Response.Redirect("/signin?returnUrl=" + Uri.EscapeDataString(p + ctx.Request.QueryString));
        return;
    }
    await next();
});
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthorization();

app.MapAuthEndpoints();
app.MapItemEndpoints();
app.MapGiftCardEndpoints();
app.MapBrandEndpoints();

app.Run();

public partial class Program { }

