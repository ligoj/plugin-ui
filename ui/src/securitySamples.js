/**
 * Samples of the "How to fix" section of the check dialog, by check code: what to type, ready to adapt. `kind` tells
 * where it goes, `system.security.sample.<kind>` in the messages. They are the code blocks of docs/security-score.md: a
 * test compares both. Every host, name and path is an example.
 */
const lines = (...parts) => parts.join('\n')

export const SAMPLES = {
  'login-mode': [
    { kind: 'ui-options', code: '-Dsecurity=Rest' },
  ],
  'mfa': [
    { kind: 'ui-options', code: '-Dsecurity.mfa.enabled=true' },
  ],
  'admins': [
    { kind: 'cli', code: lines(
      'ligoj role create --name SUPPORT \\',
      '  --api "^rest/node.*" "^rest/project.*" "^rest/subscription.*" \\',
      '  --ui "^home.*" "^project.*"',
    ) },
  ],
  'api-tokens': [
    { kind: 'cli-token', code: lines(
      'ligoj token create --id ci-90d --expiration 90d',
      'ligoj token delete --id ci',
    ) },
  ],
  'session-cookie': [
    { kind: 'ui-options', code: '-Dligoj.cookie.secure=true -Dserver.servlet.session.cookie.http-only=true -Dserver.servlet.session.cookie.same-site=lax' },
  ],
  'iam-provider': [
    { kind: 'cli', code: lines(
      'ligoj plugin install --id plugin-iam-node --version LATEST',
      'ligoj plugin install --id plugin-id --version LATEST',
      'ligoj plugin install --id plugin-id-ldap --version LATEST',
      'ligoj plugin restart --wait 60',
      '',
      '# Once the node service:id:ldap:main is created',
      'ligoj configuration set --id "feature:iam:node:primary" --value "service:id:ldap:main" --system',
      'ligoj plugin restart --wait 60',
    ) },
  ],
  'admin-api-tokens': [
    { kind: 'cli-token', code: lines(
      'ligoj token create --id ci-90d --expiration 90d',
      'ligoj token delete --id ci',
    ) },
  ],
  'initial-token': [
    { kind: 'cli-token', code: lines(
      'ligoj token create --id automation --expiration 90d',
      'ligoj token delete --id auto-install',
    ) },
  ],
  'mixed-permissions': [
    { kind: 'before', code: lines(
      'SUPPORT  api  ALL  .*',
      'SUPPORT  api  GET  ^rest/project.*',
    ) },
    { kind: 'after', code: 'SUPPORT  api  GET  ^rest/project.*' },
  ],
  'max-sessions': [
    { kind: 'ui-options', code: '-Dsecurity.max-sessions=1' },
  ],
  'api-key-login': [
    { kind: 'ui-options', code: '-Dligoj.security.login-by-api-key=false' },
    { kind: 'key-header', code: lines(
      'curl -H "x-api-user: $LIGOJ_USER" -H "x-api-key: $LIGOJ_API_KEY" \\',
      '  "https://ligoj.sample.com/ligoj/rest/session"',
    ) },
  ],
  'preauth-credentials': [
    { kind: 'ui-options', code: '-Dsecurity.pre-auth-principal=X-Amzn-Oidc-Identity -Dsecurity.pre-auth-credentials=X-Amzn-Oidc-Accesstoken' },
  ],
  'run-as-duration': [
    { kind: 'cli', code: 'ligoj configuration set --id "ligoj.run-as.browser.max-minutes" --value "20"' },
  ],
  'master-default': [
    { kind: 'key-file', code: 'podman exec ligoj-api sh -c \'umask 077; printf public > /home/ligoj/master.key\'' },
    { kind: 'key-file-env', code: 'LIGOJ_API_CRYPTO=-Dapp.crypto.file=/home/ligoj/master.key' },
    { kind: 'rotate', code: lines(
      'curl -X POST -H "x-api-user: $LIGOJ_USER" -H "x-api-key: $LIGOJ_API_KEY" \\',
      '  "https://ligoj.sample.com/ligoj/rest/system/configuration/crypto/rotate"',
    ) },
  ],
  'master-store': [
    { kind: 'vault-store', code: 'bao kv put -mount=secret ligoj/master password="$MASTER_PASSWORD"' },
    { kind: 'vault-env', code: 'LIGOJ_API_CRYPTO="-Dapp.crypto.vault.url=https://bao.sample.com:8200 -Dapp.crypto.vault.path=secret/data/ligoj/master -Dapp.crypto.vault.token-file=/home/ligoj/bao-token"' },
  ],
  'secret-not-secured': [
    { kind: 'external-value', code: 'secret/data/ligoj/service:scm:git:password' },
  ],
  'weak-secrets': [
    { kind: 'random', code: 'openssl rand -base64 24' },
  ],
  'database-password': [
    { kind: 'database-password', code: 'podman exec -it ligoj-db psql -U ligoj -c \'\\password ligoj\'' },
    { kind: 'api-options', code: '-Djdbc.password=<new password>' },
  ],
  'actuator-values': [
    { kind: 'api-options', code: '-Dmanagement.endpoint.env.show-values=NEVER -Dmanagement.endpoint.configprops.show-values=NEVER' },
  ],
  'debug-logging': [
    { kind: 'api-call', code: lines(
      'curl -X POST -H "x-api-user: $LIGOJ_USER" -H "x-api-key: $LIGOJ_API_KEY" \\',
      '  -H "Content-Type: application/json" -d \'{"configuredLevel": "INFO"}\' \\',
      '  "https://ligoj.sample.com/ligoj/manage/loggers/org.hibernate.orm.jdbc.bind"',
    ) },
  ],
  'master-weak': [
    { kind: 'rotate', code: lines(
      'curl -X POST -H "x-api-user: $LIGOJ_USER" -H "x-api-key: $LIGOJ_API_KEY" \\',
      '  "https://ligoj.sample.com/ligoj/rest/system/configuration/crypto/rotate"',
    ) },
  ],
  'api-token-secret': [
    { kind: 'cli', code: 'ligoj plugin restart --wait 60' },
  ],
  'actuator-heapdump': [
    { kind: 'api-options', code: '-Dmanagement.endpoints.web.exposure.exclude=heapdump' },
  ],
  'browser-https': [
    { kind: 'nginx', code: lines(
      'server {',
      '  listen 443 ssl;',
      '  server_name ligoj.sample.com;',
      '  ssl_certificate /etc/nginx/tls/ligoj.crt;',
      '  ssl_certificate_key /etc/nginx/tls/ligoj.key;',
      '  location /ligoj {',
      '    proxy_pass http://127.0.0.1:8080;',
      '    proxy_set_header Host $host;',
      '    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;',
      '    proxy_set_header X-Forwarded-Proto https;',
      '  }',
      '}',
    ) },
  ],
  'ui-to-api': [
    { kind: 'ui-env', code: 'ENDPOINT=https://ligoj-api.sample.com/ligoj-api' },
  ],
  'api-to-database': [
    { kind: 'api-options', code: '-Djdbc.urlparam=?reWriteBatchedInserts=true&sslmode=require' },
  ],
  'database-superuser': [
    { kind: 'database-owner', code: lines(
      'CREATE ROLE ligoj_app LOGIN;',
      '\\password ligoj_app',
      'ALTER DATABASE ligoj OWNER TO ligoj_app;',
      'ALTER SCHEMA public OWNER TO ligoj_app;',
      'SELECT format(\'ALTER TABLE public.%I OWNER TO ligoj_app\', c.relname)',
      'FROM pg_class c',
      'WHERE c.relnamespace = \'public\'::regnamespace AND c.relkind IN (\'r\', \'p\', \'v\', \'S\')',
      '  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype IN (\'a\', \'i\')) \\gexec',
    ) },
    { kind: 'api-options', code: '-Djdbc.username=ligoj_app -Djdbc.password=<new password>' },
  ],
  'url-parameters': [
    { kind: 'before', code: 'ldap://ldap.sample.com:389' },
    { kind: 'after', code: 'ldaps://ldap.sample.com:636' },
  ],
  'ssl-verify': [
    { kind: 'truststore', code: lines(
      'podman exec ligoj-api sh -c \'cat "$JAVA_HOME/lib/security/cacerts" > /home/ligoj/cacerts &&',
      '  keytool -importcert -noprompt -keystore /home/ligoj/cacerts -storepass changeit \\',
      '    -alias company-ca -file /home/ligoj/company-ca.crt\'',
    ) },
    { kind: 'api-options', code: '-Djavax.net.ssl.trustStore=/home/ligoj/cacerts' },
  ],
  'api-exposure': [
    { kind: 'api-env', code: 'SERVER_HOST=127.0.0.1' },
    { kind: 'network-policy', code: lines(
      'apiVersion: networking.k8s.io/v1',
      'kind: NetworkPolicy',
      'metadata:',
      '  name: ligoj-api',
      'spec:',
      '  podSelector:',
      '    matchLabels:',
      '      app.kubernetes.io/name: ligoj',
      '      app.kubernetes.io/component: api',
      '  ingress:',
      '    - from:',
      '        - podSelector:',
      '            matchLabels:',
      '              app.kubernetes.io/name: ligoj',
      '              app.kubernetes.io/component: ui',
      '      ports:',
      '        - port: 8081',
    ) },
  ],
  'plugin-signatures': [
    { kind: 'vendor-certificate', code: lines(
      'podman exec ligoj-api keytool -importcert -noprompt -storetype PKCS12 \\',
      '  -keystore /home/ligoj/plugin-vendors.p12 -storepass changeit \\',
      '  -alias vendor -file /home/ligoj/vendor.cer',
    ) },
  ],
  'signature-required': [
    { kind: 'api-options', code: '-Dligoj.plugin.signature.required=true' },
  ],
  'plugin-updates': [
    { kind: 'cli', code: lines(
      'ligoj plugin install --id plugin-qa --version LATEST',
      'ligoj plugin restart --wait 60',
    ) },
  ],
  'plugin-repository': [
    { kind: 'cli', code: lines(
      'ligoj configuration set --id "plugins.repository-manager.nexus.artifact.url" \\',
      '  --value "https://nexus.sample.com/repository/maven_group/"',
    ) },
  ],
  'container-root': [
    { kind: 'security-context', code: lines(
      'securityContext:',
      '  runAsNonRoot: true',
      '  runAsUser: 1001',
      '  runAsGroup: 1001',
    ) },
  ],
  'spring-profile': [
    { kind: 'both-options', code: '-Dspring.profiles.active=prod' },
  ],
  'hook-path': [
    { kind: 'cli', code: 'ligoj configuration set --id "ligoj.hook.path" --value \'^/home/hooks/[a-z-]+\\.sh( .*)?$\'' },
  ],
  'cache-network': [
    { kind: 'hazelcast', code: lines(
      '<hazelcast xmlns="http://www.hazelcast.com/schema/config">',
      '  <network>',
      '    <interfaces enabled="true">',
      '      <interface>127.0.0.1</interface>',
      '    </interfaces>',
      '    <join>',
      '      <multicast enabled="false"/>',
      '    </join>',
      '  </network>',
      '  <properties>',
      '    <property name="hazelcast.socket.bind.any">false</property>',
      '  </properties>',
      '</hazelcast>',
    ) },
    { kind: 'api-options', code: '-Dcache.location=file:/home/ligoj/hazelcast.xml' },
  ],
  'file-path': [
    { kind: 'cli', code: 'ligoj configuration set --id "ligoj.file.path" --value "^/home/files/.*"' },
  ],
}
