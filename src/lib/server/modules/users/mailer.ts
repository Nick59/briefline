import { appendFile } from 'node:fs/promises';
import nodemailer from 'nodemailer';

export interface Mail {
	to: string;
	subject: string;
	text: string;
}

export interface Mailer {
	send(mail: Mail): Promise<void>;
}

export interface SmtpConfig {
	host: string;
	port: number;
	user: string | null;
	pass: string | null;
	from: string;
}

export class SmtpMailer implements Mailer {
	readonly #transport;

	constructor(private readonly config: SmtpConfig) {
		this.#transport = nodemailer.createTransport({
			host: config.host,
			port: config.port,
			// Port 465 is TLS from the first byte; elsewhere STARTTLS is required, so credentials never cross in clear text.
			secure: config.port === 465,
			requireTLS: config.port !== 465,
			auth: config.user ? { user: config.user, pass: config.pass ?? '' } : undefined
		});
	}

	async send({ to, subject, text }: Mail): Promise<void> {
		await this.#transport.sendMail({ from: this.config.from, to, subject, text });
	}
}

/** Without SMTP the message goes to stdout, so a developer can follow the link. */
export class ConsoleMailer implements Mailer {
	constructor(private readonly file: string | null = null) {}

	async send(mail: Mail): Promise<void> {
		console.warn(
			`[mail] SMTP is not configured; printing the message instead.\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`
		);
		if (this.file) await appendFile(this.file, `${JSON.stringify(mail)}\n`);
	}
}

export class FakeMailer implements Mailer {
	readonly sent: Mail[] = [];

	async send(mail: Mail): Promise<void> {
		this.sent.push(mail);
	}

	/** The first URL in the latest message to `to`. */
	linkTo(to: string): string | undefined {
		return this.sent.findLast((m) => m.to === to)?.text.match(/https?:\/\/\S+/)?.[0];
	}
}

export function createMailer(smtp: SmtpConfig | null, file: string | null): Mailer {
	return smtp ? new SmtpMailer(smtp) : new ConsoleMailer(file);
}
