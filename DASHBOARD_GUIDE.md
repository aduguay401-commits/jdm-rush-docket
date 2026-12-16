# Docket dashboard guide

## Start the day

Open **Today** to see new buyers, unread messages, answers, research and approved purchases awaiting deposit. Select a count to show those records. A docket can qualify for several queues, so the total list counts each docket once. Check **Table** for the full list in your active or archived view. The **Cards** tab retains the earlier dashboard, including the agent quote pool and the 30-day Find My JDM summary.

**Pipeline** uses the current sales stage. It shows elapsed days where Docket has a recorded transition. Marking a deposit paid does not supply a date. Use the existing full docket actions for research, sending reports, approvals, purchases and payments. Changing a staff task cannot advance those milestones.

In **Today**, **Table** and **Pipeline**, press / to focus search or Escape in the preview to close it. On mobile, tap **Filters** for readiness, stage, source, owner and sorting. **Save filters** stores one preset per staff account and archive view in this browser. It excludes the customer search text. Select **Restore filters** to reuse it.

## Follow-up and handoff

Select a customer to open the preview. Check existing activity and coordinate with the current owner before outreach. Choose an owner, one next action, status and due time, then save before making the call. Times are displayed in your device time zone. Due today means still due today, and overdue means already past due. **Upcoming** includes all future dates. **My tasks** includes scheduled tasks owned by the current user. Unread messages remain visible even during a snooze. Use **Refresh** to check for new activity.

After a call, text, email or WhatsApp exchange, select the channel, outcome and private staff note. Choose **Done** to close the task or set the next follow-up. The assigned owner can also use **Complete task** directly on a row to close the task without recording a contact. **Internal** records a change without counting a contact. Logging a contact does not send a message. Calls and WhatsApp require manual entry. A snooze affects the dashboard only. It does not change automated email sequences. If another user saves first, refresh and check their entry before retrying.

## Admin reporting

**Performance** groups the currently loaded active or archived dockets by creation date. A customer can have more than one docket. Conversion measures dockets with the deposit flag. Source uses the recorded intake channel even if the buyer later creates a customer account. First outreach measures elapsed time to a recorded staff contact attempt, question or qualifying staff email. Automatic welcomes are excluded. Missing times do not count. Budget ranges are listed separately from the average of exact amounts.

Paid invoices sum recorded amounts for paid invoice rows and can include deposit or transport payments. Enter revenue and direct costs separately under **Record deal financials** in a customer's preview. Gross profit equals recorded revenue less direct costs. Reports reflect the latest saved amounts. Owner counts reflect current assignments. Admins can record a reason when closing a sale as lost.

## Enable private staff storage

The project owner runs [migration 020](supabase/migrations/020_docket_workspace.sql) once in the Docket project's Supabase SQL Editor. Paste the complete file into a new query, run it, and refresh both dashboards. No redeploy is required. Check that **My tasks** appears and that **Record deal financials** appears only in Admin previews. The migration is transactional, can be run again, and leaves existing dockets unchanged.

Until the tables are available, the dashboard indicates that shared follow-ups are unavailable. Assignments, due queues, snoozes, private contact logs and admin financial entry require this step. Existing records, pipeline, saved filters, history, loss reasons and reports based on existing data remain available.
