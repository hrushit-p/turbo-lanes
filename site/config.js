// Public settings for the online features. The publishable (anon) key is safe to ship in a web page:
// the database's row-level security rules decide what each player can see and change.
// Leave supabaseKey empty to run the game in guest-only mode.
window.TL_CONFIG = {
  supabaseUrl: 'https://wvlbudqyooowhkqprupw.supabase.co',
  supabaseKey: 'sb_publishable_wThng1U374BlzXR8BBinFQ_GbaDxOuG',
  // Sign-in needs an email address, so one is made up from the username. It never receives mail.
  emailDomain: 'players.turbolanes.invalid',
};
