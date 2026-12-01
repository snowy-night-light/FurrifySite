FROM nginx:alpine

# Remove default nginx website
RUN rm -rf /usr/share/nginx/html/*

# Create custom nginx configuration for HTML5 routing inline
RUN printf 'server {\n\
    listen 80;\n\
    server_name localhost;\n\
    root /usr/share/nginx/html;\n\
    index index.html;\n\
    location / {\n\
        try_files $uri $uri/ /index.html;\n\
    }\n\
    location = /env.js {\n\
        add_header Cache-Control "no-store";\n\
    }\n\
}\n' > /etc/nginx/conf.d/default.conf

COPY dist/FurrifySite/browser /usr/share/nginx/html
# nginx's worker runs as the unprivileged `nginx` user: make every file readable (and every folder enterable)
# whatever permissions the files had on the build machine, or nginx answers 403 for them.
RUN chmod -R a+rX /usr/share/nginx/html

# Generates env.js from the FURRIFY_* variables on container start (run by the nginx entrypoint)
COPY src/environments/runtime-env.variables.json /etc/furrify/runtime-env.variables.json
COPY --chmod=755 docker/40-furrify-env.sh /docker-entrypoint.d/40-furrify-env.sh

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
