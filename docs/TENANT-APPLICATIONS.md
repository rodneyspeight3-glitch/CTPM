# Tenant application access

The tenant dashboard and My applications use the authenticated tenant's account. Existing applications connect automatically after email verification or management identity confirmation, using the account email. An applicant can also claim an individual application with its private receipt and a matching account email. A typed name, property address, signup link, or shared property never grants access to another person's application.

Property inventory in the tenant portal includes only properties on those proven applications and the tenant's active leases. Address-only applications keep their entered address without guessing a property match. Maintenance property choices still require an active lease; an application does not assign a resident's home. Public vacancies remain a public catalogue; private applications, documents, leases, and other tenant records remain protected.

The application tracker shows current status, dated status changes, and applicant-facing document requests. It excludes financial answers, supporting document contents, staff notes, and staff identities. Decision and Pending remain separate labels. Visible progress refreshes every minute and when the page becomes visible. Unchanged responses preserve open details and receipt input.

**View submitted application** is available on each application in Dashboard and My applications. It opens a read-only copy of that tenant's saved answers, including personal details, employment, rental history, additional questions, and their message. The detail endpoint applies the same ownership checks as private application tracking, returns an explicit set of form fields, and disables response caching. Supporting document categories and upload dates are listed; file contents, staff notes, private review data, and other applicants' answers are excluded. Earlier forms show missing fields as unrecorded rather than inventing answers. Viewing the copy does not modify the submission.

## Registration invitations

Agents and administrators can select **Invite applicant to register** in application review or an applicant lease's progress dialog. The form shows the actual applicant name/email, requires the sender's current password and explicit send confirmation, and queues one transactional invitation. It does not create an account, assign a property, change a password, or replace a private lease link.

The server checks the recipient and application version, refuses invitations for existing accounts or inactive applications, rate-limits invitations, and deduplicates repeated send references. Before delivery it rechecks applicant email, staff access, application status, and account creation. Delivery appears in Email history as **Registration invitation**. This individually requested invitation does not subscribe an applicant to general email updates.

The recipient registers at the shared sign-in/sign-up page, chooses their own password, and verifies their application email. Their application and related property then appear in their tenant space. Account creation does not approve an application, reserve a home, or activate a lease.

## Verification

`npm test` includes API isolation, registration-invitation authorization and mocked delivery, receipt ownership, pre-registration application matching, private status history, requested document uploads, and tenant layouts at 320, 390, 768, 900, and 1440 pixels in day/night themes. Browser preview images use fictional applicants in an isolated database and are written to `/tmp/ctpm-tenant-preview` by default; set `CTPM_PREVIEW_DIR` to change that destination.
