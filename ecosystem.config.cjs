module.exports = {
  apps: [
    {
      name: 'agrotech-api',
      cwd: '/home/dev/agrotech/apps/api',
      script: 'dist/main.js',
      env: {
        NODE_ENV: 'production',
        API_PORT: '3000',
        FRONTEND_URL: 'http://89.117.146.226:4173',
      },
      max_memory_restart: '512M',
      autorestart: true,
    },
    {
      name: 'agrotech-web',
      cwd: '/home/dev/agrotech',
      script: 'serve-web.js',
      env: {
        WEB_PORT: '4173',
        WEB_HOST: '0.0.0.0',
      },
      max_memory_restart: '256M',
      autorestart: true,
    },
  ],
};
