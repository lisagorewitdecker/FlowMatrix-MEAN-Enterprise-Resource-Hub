"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendPasswordResetEmail = exports.isEmailConfigured = void 0;
const nodemailer_1 = __importDefault(require("nodemailer"));
let cachedConfig;
let cachedTransporter;
const isEmailConfigured = () => Boolean(process.env.SMTP_HOST?.trim());
exports.isEmailConfigured = isEmailConfigured;
const getSmtpConfig = () => {
    const host = process.env.SMTP_HOST?.trim();
    if (!host)
        return undefined;
    const portValue = process.env.SMTP_PORT?.trim();
    const port = portValue ? Number(portValue) : 587;
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('SMTP_PORT must be a valid port number.');
    }
    const secureValue = process.env.SMTP_SECURE?.trim().toLowerCase();
    let secure = port === 465;
    if (secureValue) {
        if (secureValue !== 'true' && secureValue !== 'false') {
            throw new Error('SMTP_SECURE must be either true or false.');
        }
        secure = secureValue === 'true';
    }
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS;
    if (Boolean(user) !== Boolean(pass)) {
        throw new Error('SMTP_USER and SMTP_PASS must both be provided when SMTP authentication is used.');
    }
    return {
        host,
        port,
        secure,
        ...(user && pass ? { auth: { user, pass } } : {}),
        from: process.env.MAIL_FROM?.trim() || user
    };
};
const getTransporter = (config) => {
    const configKey = JSON.stringify(config);
    if (!cachedTransporter || cachedConfig !== configKey) {
        const { from: _from, ...transportOptions } = config;
        cachedTransporter = nodemailer_1.default.createTransport(transportOptions);
        cachedConfig = configKey;
    }
    return cachedTransporter;
};
const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => {
    const entities = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    };
    return entities[character];
});
const sendPasswordResetEmail = async (to, link) => {
    const config = getSmtpConfig();
    if (!config)
        return { sent: false };
    await getTransporter(config).sendMail({
        from: config.from,
        to,
        subject: 'Reset your FlowMatrix password',
        text: `We received a request to reset your FlowMatrix password. Use this link to choose a new password: ${link}\n\nIf you did not request a password reset, you can ignore this email.`,
        html: `<p>We received a request to reset your FlowMatrix password.</p><p><a href="${escapeHtml(link)}">Reset your password</a></p><p>If you did not request a password reset, you can ignore this email.</p>`
    });
    return { sent: true };
};
exports.sendPasswordResetEmail = sendPasswordResetEmail;
