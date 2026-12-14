import { isIP } from 'node:net';

const v4Bytes = (ip: string) => ip.split('.').map(Number);

function blockedV4([a, b, c]: number[]): boolean {
	return (
		a === 0 ||
		a === 10 ||
		a === 127 ||
		(a === 100 && b >= 64 && b <= 127) ||
		(a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 168) ||
		(a === 192 && b === 0 && c === 0) ||
		a >= 224
	);
}

/** Expands an IPv6 text form into its 16 bytes; a dotted IPv4 tail counts as the last 4. */
function v6Bytes(ip: string): number[] {
	const text = ip.split('%')[0];
	const tail = text.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
	const head = tail ? `${tail[1]}0:0` : text;
	const [left, right] = head.split('::');
	const groups = (part: string | undefined) => (part ? part.split(':') : []);
	const l = groups(left);
	const r = groups(right);
	const all = right === undefined ? l : [...l, ...Array(8 - l.length - r.length).fill('0'), ...r];
	const bytes = all.flatMap((group) => {
		const n = parseInt(group, 16);
		return [n >> 8, n & 255];
	});
	if (tail) bytes.splice(12, 4, ...v4Bytes(tail[2]));
	return bytes;
}

/** True for any address a server-side request must not reach: loopback, private, link-local, CGNAT, multicast, unspecified and IPv6 forms that embed them. */
export function isBlockedAddress(ip: string): boolean {
	const family = isIP(ip);
	if (family === 4) return blockedV4(v4Bytes(ip));
	if (family !== 6) return true;
	const b = v6Bytes(ip);
	const zeros = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
	if (zeros(0, 15) && b[15] <= 1) return true;
	if (zeros(0, 10) && ((b[10] === 255 && b[11] === 255) || zeros(10, 12)))
		return blockedV4(b.slice(12));
	// NAT64 well-known prefix 64:ff9b::/96
	if (b[0] === 0 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b && zeros(4, 12))
		return blockedV4(b.slice(12));
	return (b[0] & 0xfe) === 0xfc || (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) || b[0] === 0xff;
}
