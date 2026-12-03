/*
ACCOUNT DATA LOGIC: This feature's Supabase operations; it does not draw pages.
The client is passed in so tests can supply simulated responses.
async/await waits for network results; throw sends errors back to the calling form.
*/
// Create an account handler. origin supplies the website address for confirmation-email return links.
export function createAccountService(client, origin) {
  // Load the role and name from the profiles table, not a role selected in the login form.
  // The database must protect this table with appropriate policies.
  async function profile(authUser) {
    const { data, error } = await client
      .from("profiles")
      .select("id, full_name, role, company")
      .eq("id", authUser.id)
      .single();
    if (error || !data)
      throw new Error(
        "Your account profile is not ready. Check that the Supabase setup SQL has been applied.",
      );
    if (!["client", "inspector"].includes(data.role))
      throw new Error(
        "Your account role is not valid. Please contact support.",
      );
    return {
      id: data.id,
      name: data.full_name,
      email: authUser.email,
      role: data.role,
      company: data.company,
    };
  }
  // Dispatch a local action name: me, logout, signup or login. These names are not HTTP routes.
  return async (path, form = {}) => {
    // Restore the session, verify the user with Supabase, then load the account profile.
    if (path === "me") {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      // A successful signup may still require email confirmation before a session is available.
      if (!data.session) return { user: null };
      const { data: verified, error: verifyError } =
        await client.auth.getUser();
      if (verifyError) throw verifyError;
      return { user: await profile(verified.user) };
    }
    // Sign out through Supabase; navigation is handled by the UI.
    if (path === "logout") {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      return { ok: true };
    }
    // Remove outside spaces and normalize email letters to lowercase.
    const email = form.email?.trim().toLowerCase();
    // Validate basic input and create a Supabase Auth account. Metadata carries initial profile details.
    // Configured database logic must create the profiles row; this code does not insert that row directly.
    if (path === "signup") {
      if (!["client", "inspector"].includes(form.role))
        throw new Error("Choose Client or Inspector.");
      if (!form.name?.trim() || form.name.trim().length < 2)
        throw new Error("Enter your full name.");
      if (!form.password || form.password.length < 10)
        throw new Error("Use at least 10 characters for your password.");
      const { data, error } = await client.auth.signUp({
        email,
        password: form.password,
        options: {
          emailRedirectTo: origin + "/auth/callback",
          data: {
            full_name: form.name.trim(),
            role: form.role,
            company:
              form.role === "inspector" ? (form.company || "").trim() : "",
          },
        },
      });
      if (error) throw error;
      if (!data.session) return { user: null, confirmationRequired: true };
      return { user: await profile(data.user) };
    }
    // Verify email/password, then use the saved profile to choose the workspace.
    if (path === "login") {
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password: form.password,
      });
      if (error) throw error;
      return { user: await profile(data.user) };
    }
    throw new Error("Unknown account action.");
  };
}
