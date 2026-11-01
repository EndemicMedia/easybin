const { test, expect } = require('@playwright/test');

test.describe('CSP and Resource Loading Tests', () => {
  test('TailwindCSS loads without CSP violations', async ({ page }) => {
    const cspViolations = [];
    const messages = [];
    
    page.on('console', msg => {
      messages.push(msg.text());
      if (msg.text().includes('Content Security Policy')) {
        cspViolations.push(msg.text());
      }
    });
    
    await page.goto('http://localhost:5050');
    await page.waitForTimeout(3000);
    
    await expect(page.locator('link[href="src/css/utilities.css"]')).toHaveCount(1);
    await expect(page.locator('script[src*="tailwindcss"]')).toHaveCount(0);
    await expect(page.locator('#api-keys-modal')).toBeHidden();
    const tailwindLoaded = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.className = 'bg-blue-600';
      document.body.appendChild(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color === 'rgb(37, 99, 235)';
    });
    expect(tailwindLoaded).toBe(true);
    
    console.log('TailwindCSS loaded:', tailwindLoaded);
    console.log('CSP violations:', cspViolations);
    console.log('Console messages:', messages.filter(m => 
      m.includes('TailwindCSS') || 
      m.includes('cdn.jsdelivr') || 
      m.includes('Content Security Policy')
    ));
    
    // Should have no CSP violations for TailwindCSS
    const tailwindCSPViolations = cspViolations.filter(v => v.includes('tailwindcss'));
    expect(tailwindCSPViolations.length).toBe(0);
  });
  
  test('Application loads with proper security headers', async ({ page }) => {
    const response = await page.goto('http://localhost:5050');
    
    // Check security headers
    const headers = response.headers();
    console.log('Security headers:', {
      csp: headers['content-security-policy'],
      xFrameOptions: headers['x-frame-options'],
      xContentType: headers['x-content-type-options'],
      referrerPolicy: headers['referrer-policy']
    });
    
    expect(headers['content-security-policy']).toContain('default-src');
    expect(headers['content-security-policy']).toContain('cdn.jsdelivr.net');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
  });
  
  test('CSP allows the AI vision endpoints', async ({ page }) => {
    const response = await page.goto('http://localhost:5050');
    const csp = response.headers()['content-security-policy'];

    // The multi-provider vision client connects to these endpoints at scan time;
    // the CSP connect-src must allow them or scanning would be blocked.
    expect(csp).toBeTruthy();
    expect(csp).toContain('connect-src');
    expect(csp).toContain('gen.pollinations.ai');

    console.log('✅ CSP allows AI vision endpoints');
  });
});