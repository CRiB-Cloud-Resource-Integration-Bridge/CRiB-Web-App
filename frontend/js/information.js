'use strict';

const feedback = 'https://github.com/CRiB-Cloud-Resource-Integration-Bridge/CRiB-Web-App/issues';
const draft = 'Draft pending team and appropriate legal review';
const information = {
  terms: ['Terms of Service', draft, [
    ['Acceptance', 'These draft terms describe conditions of access to the CRiB educational alpha. Review the published terms before using the service.'],
    ['The service', 'CRiB provides a workspace for authorized cloud-storage connections. Current capabilities depend on the provider and permissions granted. This educational pre-release service may change or end.'],
    ['Eligibility and accounts', 'Use CRiB only if you can lawfully agree to its terms and hold any required permission to use your CRiB and provider accounts. Keep account details current and protect your credentials.'],
    ['Authorization', 'Connect only accounts and resources you own or are authorized to access. Provider permissions and terms continue to apply.'],
    ['Acceptable use', 'Use CRiB lawfully. Do not impersonate others, access accounts without permission, distribute harmful content, disrupt services, or bypass security or provider limits.'],
    ['Third-party services', 'Cloud services control their own availability, resources and permissions. Render hosts the application, Neon supplies PostgreSQL, and Google supplies identity and Drive access. Their own terms apply.'],
    ['Ownership', 'You retain your rights in your content. Authorizing CRiB permits temporary processing needed to supply the features you request.'],
    ['Availability and limitations', 'Provider outages, interrupted operations, lost account access, permission changes and service limits can prevent use. Keep essential originals and backups with providers you control.'],
    ['Security responsibilities', 'Protect your account, use a trusted device, sign out on shared devices and promptly revoke suspicious permissions through your provider.'],
    ['Warranties', 'To the extent permitted by applicable law, the alpha is offered as available without implied warranties of fitness, availability or uninterrupted operation.'],
    ['Liability', 'To the extent permitted by law, the operator limits liability for indirect loss arising from outages, third-party failures, interrupted operations or reliance on this alpha. Mandatory rights and liabilities that cannot lawfully be restricted still apply.'],
    ['Suspension and termination', 'Access may be suspended for abuse, security, or operational reasons. You may stop using CRiB and revoke your provider grants at any time.'],
    ['Changes', 'The team may update the service and terms. Material changes should be communicated through the application or another confirmed channel.'],
    ['Contact', '[Operator, contact channel and applicable jurisdiction pending confirmation.] Use Help & feedback for public project feedback.']
  ]],
  privacy: ['Privacy Policy', draft, [
    ['Scope', 'This draft describes data processed through CRiB, its sign-in methods and connected cloud storage. Providers also have their own policies.'],
    ['Project operator', '[Project operator and private privacy contact pending confirmation.]'],
    ['Information collected', 'Account names and email addresses, password hashes where applicable, Google identity identifiers, session records, encrypted provider refresh tokens, and connection status, timestamps and provider account details.'],
    ['Purpose', 'CRiB processes this information to authenticate users, keep sessions active, manage authorization, enforce access limits and supply requested workspace features.'],
    ['Authentication', 'CRiB stores password hashes for local passwords. For Google sign-in it verifies the identity response and uses the Google account identifier to recognize the user.'],
    ['Provider authorization', 'A separate consent grant allows the Google Drive integration to act within its current read-only permission. Provider credentials and refresh tokens stay on the server.'],
    ['Temporary processing', 'Listings, searches, file metadata and permitted downloads are processed on demand. CRiB keeps no persistent file library, independent metadata archive or search-history database. Browser history can retain search terms and resource identifiers.'],
    ['Cookies and preferences', 'An essential session cookie identifies your signed-in session. Theme and interface style are saved on your device. Use browser settings to clear them.'],
    ['Infrastructure', 'Render hosts the application, Neon stores its PostgreSQL records and Google Cloud provides identity and Drive APIs. Infrastructure providers may operate request logs under their own practices.'],
    ['Sharing and Google data', 'CRiB uses Google API data to provide user-facing features. Use and transfer of information received from Google APIs will adhere to the Google API Services User Data Policy, including its Limited Use requirements. The team must review operational access and any disclosures before publishing this policy.'],
    ['Retention and deletion', 'Persistent account and authorization records support ongoing access. Disconnect removes the local grant. [Retention, backups and manual deletion procedures pending confirmation.]'],
    ['Security', 'CRiB hashes passwords, encrypts stored refresh tokens, uses session protections and checks resource access through the authorized provider account.'],
    ['Rights and choices', 'You can sign out, clear local preferences and disconnect provider accounts. [Process and private channel for access, correction and deletion requests pending confirmation.]'],
    ['Revoking authorization', 'Use Cloud connections to disconnect. CRiB requests provider revocation and reports if it could not confirm it. You can also revoke access through your provider account.'],
    ['Changes', 'The team intends to update this policy as the service changes and communicate material updates through the confirmed publication channel.'],
    ['Contact', '[Private privacy contact and response process pending confirmation.] Keep personal information out of public project issues.']
  ]],
  help: ['Help & feedback', '', [
    ['Getting started', 'Connect a supported cloud-storage account and open My files to browse your resources.'],
    ['Managing connections', 'Use Cloud connections to add, reconnect or disconnect storage accounts.'],
    ['Need help?', 'If you cannot sign in, use the method you originally registered with. If access has expired, reconnect the account. If a file is unavailable, check your permissions with its provider.'],
    ['Report an issue or suggest an improvement', 'GitHub Issues are public. Keep personal files, credentials, access tokens and account identifiers out of reports.']
  ]]
};

function informationContent(key) {
  const sections = information[key][2].map(([heading,copy]) => `<section><h2>${esc(heading)}</h2><p>${esc(copy)}</p></section>`).join('');
  if (key === 'privacy') return sections + '<a class="linkish" href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>';
  if (key !== 'help') return sections;
  return sections + `<div class="detail-actions"><a class="btn btn-primary" href="${feedback}/new?title=Bug%3A%20">Report a bug</a>
    <a class="btn btn-light" href="${feedback}/new?title=Feature%3A%20">Suggest a feature</a>
    <a class="btn btn-light" href="${feedback}">View existing issues</a></div>`;
}
