const config = { async headers() { return [{ source:'/(.*)',headers:[{key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'same-origin'},{key:'Permissions-Policy',value:'microphone=(self), camera=()'},{key:'X-Frame-Options',value:'DENY'}] }]; } };
export default config;
