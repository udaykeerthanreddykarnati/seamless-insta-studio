import os from 'node:os';

function isPrivateLanIpv4(address: string): boolean {
  if (address.startsWith('192.168.')) return true;
  if (address.startsWith('10.')) return true;
  if (address.startsWith('172.')) {
    const secondOctet = Number(address.split('.')[1]);
    return secondOctet >= 16 && secondOctet <= 31;
  }
  return false;
}

interface Candidate {
  name: string;
  address: string;
  score: number;
}

export function getLanIp(): string {
  const interfaces = os.networkInterfaces();
  const candidates: Candidate[] = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const info of addrs) {
      const isIpv4 = info.family === 'IPv4' || (info.family as unknown) === 4;
      if (!isIpv4 || info.internal) continue;
      if (!info.address || info.address.startsWith('169.254.')) continue;

      let score = 0;
      if (name === 'en0') score += 100;
      else if (name === 'en1') score += 90;
      else if (name.startsWith('en')) score += 60;

      if (isPrivateLanIpv4(info.address)) score += 20;

      candidates.push({ name, address: info.address, score });
    }
  }

  if (candidates.length === 0) return 'localhost';

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].address;
}

export function getLanBaseUrl(port: number): string {
  return `http://${getLanIp()}:${port}`;
}
