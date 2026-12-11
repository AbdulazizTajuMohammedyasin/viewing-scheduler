# What broke and why

These problems were found by the tests while building the app. The first five have tests that failed before the fix and pass after it.

**Simultaneous bookings deadlocked.** The 20-requests-at-one-slot test never produced a double booking: the exclusion constraints held. But after the winner committed, two losers could each find the other's unfinished row in the constraint's index and wait for it. Postgres breaks such a deadlock only after a second, the waits piled up, and in bad rounds up to 18 of 20 requests timed out (HTTP 500 or 504) instead of getting a clear 409. Fix: a booking first takes a transaction lock for its agent, then its property, always in that order, so competitors queue instead of forming a cycle. Every round now ends with one success and 19 conflicts within about 40 ms.

**Signing out signed out everywhere.** Calendar tests failed only in the full suite. Supabase's `signOut()` ends all of a user's sessions by default, so one test signing out the demo admin logged out the other tests' browsers; a real admin signing out on a phone would have been logged out at the office too. Fix: sign out of the current browser only.

**Live updates arrived as an anonymous user.** The browser connected to Realtime before loading the session from its cookie, so it joined without a login and received only empty "401" notices. Fix: hand the user's token to Realtime before subscribing.

**A live update could swallow a click.** A refresh triggered by a colleague's change, arriving while a page change is loading, replaces that page change, so "Next week" sometimes did nothing. With a slow page and a change every 300 ms it happened in 4 of 4 attempts. Fix: refreshes wait until the page change has finished, then one runs.

**An applicant's action could outlive a replaced link.** A cancel waiting for the viewing's lock while staff sent a new link went ahead with the old link, because the link was checked only before waiting. Fix: check it again after taking the lock. A related check depended on the query plan: with no viewings and no index available, Postgres skipped the link check and a bad token got an empty success instead of a 404. Fix: validate the token in its own step first.

**The test suite overloaded the app.** Browser tests timed out at random. Every calendar page prefetched each slot and viewing link, again after every live refresh, with nine browsers in parallel against one server. Fix: no prefetching on those repeated links, and four test workers instead of nine; six full runs in a row then passed.
