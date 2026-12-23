# MCAN Osun Volunteer Portal — Admin Guide

## Signing In
1. Click **Admin** in the top navigation bar.
2. Click **Sign in with Google** using your authorized Google account.
3. Access is scoped automatically by role:
   - **Super Admin**: Full access across all departments, zones, settings, question approvals, team management, backups, and audit logs.
   - **Department Reviewer**: Views, grades, and updates applicants within their assigned department only.
   - **Zone Coordinator**: Views and updates applicants within their assigned zone (A–E) only.

## Step 1: Approve Draft Question Banks (Required Before Go-Live)
All drafted questions start in **Draft — awaiting approval** state so no question goes live unreviewed:
1. Open **Questions** in the admin sidebar.
2. Filter by category (`deen`, `ethics`, `role`, `written`, `experience`).
3. Verify every **Deen** question cites an authentic source (`Qur'an` or `Sahih al-Bukhari` / `Sahih Muslim`) and avoids disputed matters.
4. Click **Approve** on individual questions or **Approve Drafts** to publish the filtered bank.

## Step 2: Set Closing Date & Post Limits
Under **Settings & Team**:
- Set the official **Closing Date & Time** (shown on the welcome page; registration closes automatically afterward).
- Adjust the **Assessment Timer** (default 20 minutes) or **Welcome Page Note**.
- Toggle any post **Open / Closed** or enter an optional **Application Limit** (leave blank for unlimited).

## Step 3: Reviewing & Grading Applicants
1. Open **Applicants**.
2. Search by name, Volunteer Number, NYSC code, or WhatsApp number. Combine filters for Department, Post, Zone, LGA, Status, and Score range.
3. Click any applicant row to open the review drawer:
   - **Open WhatsApp Chat**: Launches a pre-filled chat link directly to the applicant's `+234` number.
   - **Grade Written Rubric (30 marks)**:
     - Understanding: 0–10
     - Practicality: 0–10
     - Islamic Conduct: 0–5
     - Clarity: 0–5
     - Saving automatically computes the final score out of **100** and moves `Submitted` applicants to `Under review`.
   - **Experience Responses**: Read the 3 unscored short answers.
   - **Tab Switches Flagged**: Indicates how many times the candidate left the tab during the assessment (informational only; never auto-disqualifies).
   - **Update Status**: Choose `Submitted`, `Under review`, `Shortlisted`, `Appointed`, or `Not selected`, and add private reviewer notes.

## Step 4: Resetting an Attempt
If a candidate experienced a verified severe outage:
1. Open the applicant drawer.
2. Enter a **mandatory reason** (recorded permanently in the audit log and attempt history).
3. Click **Reset Attempt With Reason**.
4. The candidate can immediately resume using their Volunteer Number and WhatsApp number for a fresh timed attempt.

## Step 5: Reports, Vacant Posts & Backups
- **Overview** shows totals per post, zone, and all 30 LGAs, highlighting **Vacant** posts in warm gold.
- **Export Excel (.xlsx)** inside Applicants downloads a spreadsheet respecting your active role scope and filters.
- **Download JSON Backup** inside Settings & Team exports a complete snapshot of settings, posts, questions, applicants, assessments, and audit logs.
