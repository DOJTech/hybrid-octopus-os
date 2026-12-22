// Decides whether an address is private or otherwise unsafe to connect to.
const net=require('net'),BL=new net.BlockList();
for(const c of['10.0.0.0/8','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.168.0.0/16','0.0.0.0/8','100.64.0.0/10','192.0.0.0/24','198.18.0.0/15','224.0.0.0/4','240.0.0.0/4']){const[a,b]=c.split('/');BL.addSubnet(a,+b,'ipv4')}
BL.addAddress('::','ipv6');BL.addAddress('::1','ipv6');
for(const[a,b]of[['fc00::',7],['fe80::',10],['ff00::',8],['64:ff9b::',96],['2001:db8::',32]])BL.addSubnet(a,b,'ipv6');
// IPv4 addresses written in IPv6 form (::ffff:a.b.c.d) are judged by the IPv4 rules above. Anything that is not an IP address is refused.
const isPrivate=a=>{const f=net.isIP(a);return f?BL.check(a,f===6?'ipv6':'ipv4'):true};
module.exports={isPrivate};
