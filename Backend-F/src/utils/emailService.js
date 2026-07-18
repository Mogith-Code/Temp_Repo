// emailService.js — Console-log fallback (no SMTP configured)
// In production, replace the sendMail logic with nodemailer + real SMTP credentials.

const sendOTP = async (toEmail, otp, purpose = 'login') => {
    const subject =
        purpose === 'registration'
            ? 'SmartGN – Email Verification Code'
            : 'SmartGN – Login Verification Code';

    const body = `
==============================
  SmartGN Verification Code
==============================
Purpose  : ${purpose.toUpperCase()}
Email    : ${toEmail}
OTP Code : ${otp}
Expires  : 5 minutes
==============================
(This is a dev-mode console log. Configure SMTP to send real emails.)
`;

    // DEV MODE: Print to console instead of sending email
    console.log('\n📧 [EMAIL SERVICE - DEV MODE]');
    console.log(`To      : ${toEmail}`);
    console.log(`Subject : ${subject}`);
    console.log(body);

    // Return a resolved promise so calling code doesn't break
    return Promise.resolve({ accepted: [toEmail], mode: 'console' });
};

const sendNotification = async (toEmail, subject, message) => {
    console.log('\n📧 [EMAIL NOTIFICATION - DEV MODE]');
    console.log(`To      : ${toEmail}`);
    console.log(`Subject : ${subject}`);
    console.log(`Message : ${message}`);
    return Promise.resolve({ accepted: [toEmail], mode: 'console' });
};

module.exports = { sendOTP, sendNotification };
