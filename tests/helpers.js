import { expect } from '@playwright/test';

// Read credentials from environment variables. Set these in a local .env file
// (see .env.example) or via GitHub Actions secrets.
if (!process.env.POSTCODE || !process.env.EMAIL) {
	throw new Error(
		'POSTCODE and EMAIL environment variables must be set.\n' +
		'Copy .env.example to .env and fill in your values.'
	);
}

export const POSTCODE = process.env.POSTCODE;
export const EMAIL = process.env.EMAIL;

// UK postcode pattern — used to detect postcode-format text on the page
export const POSTCODE_RE = /[A-Z]{1,2}\d{1,2}[A-Z]?\s?\d[A-Z]{2}/i;

/**
 * Creates a browser context with ad/video networks blocked, then logs in to
 * pickmypostcode.com. Returns { context, page } ready for use in tests.
 *
 * @param {import('@playwright/test').Browser} browser
 * @returns {Promise<{ context: import('@playwright/test').BrowserContext, page: import('@playwright/test').Page }>}
 */
export async function loginAndBlockNetworks(browser) {
	const context = await browser.newContext();

	// Block ad and video networks to reduce noise and speed up page loads
	await context.route(/cdn\.target-video\.com/, route => route.abort());
	await context.route(/player\.target-video\.com/, route => route.abort());
	await context.route(/show-ad\.js/, route => route.abort());
	await context.route(/static\.criteo\.net/, route => route.abort());
	await context.route(/cmp\.inmobi\.com/, route => route.abort());

	const page = await context.newPage();

	await page.goto('https://pickmypostcode.com/');

	// Dismiss the cookie notice that appears on first visit
	await page.getByRole('button', { name: 'No thanks' }).click();

	// Open the sign-in modal. Logged-out visitors are now redirected to a /join/ landing page
	// with a single header "Sign in" button; the classic layout had several (hidden mobile
	// nav, hidden modal, visible desktop nav). Click whichever one is visible.
	await page.getByRole('button', { name: 'Sign in' }).filter({ visible: true }).first().click();

	// Scope to the sign-in form: the landing page has its own "Your postcode" textboxes
	// (for registration) that would otherwise also match.
	const signInForm = page.locator('form').filter({ hasText: 'Sign into your account' });
	await signInForm.getByRole('textbox', { name: 'Your postcode' }).fill(POSTCODE.toLowerCase());
	await signInForm.getByRole('textbox', { name: 'Your email address' }).fill(EMAIL);
	await signInForm.getByRole('button').click();
	await expect(signInForm).toBeHidden({ timeout: 15000 });

	// Dismiss the GDPR consent dialog if it appears (shown on first login of the day)
	const disagreeButton = page.getByRole('button', { name: 'DISAGREE' });
	// (isVisible() doesn't wait, so use waitFor() to give the dialog time to appear.)
	if (await disagreeButton.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
		await disagreeButton.click();
	}

	// Signing in from the /join/ landing page may leave us there; go to the homepage so
	// callers start from the Main Draw page as before.
	if (new URL(page.url()).pathname.startsWith('/join')) {
		await page.goto('https://pickmypostcode.com/');
	}

	return { context, page };
}
