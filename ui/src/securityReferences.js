/**
 * References of the security checks, shown in the check dialog: the same labels and links, in the same order, as in the
 * "References" of the check section in docs/security-score.md of the host. A test compares both.
 */

const LIGOJ = 'https://github.com/ligoj/ligoj/blob/master/'

/** Links by check code. The names of the products and of their documentation pages are not translated. */
export const REFERENCES = {
  'login-mode': [
    { label: 'Ligoj: Login', url: `${LIGOJ}DOC.md#login` },
    { label: 'Spring Security: OAuth 2.0 login', url: 'https://docs.spring.io/spring-security/reference/servlet/oauth2/login/index.html' },
  ],
  mfa: [
    { label: 'Ligoj: Multi-factor authentication', url: `${LIGOJ}DOC.md#multi-factor-authentication` },
    { label: 'OWASP: Multifactor authentication', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html' },
  ],
  'mfa-admins': [
    { label: 'Ligoj: Multi-factor authentication', url: `${LIGOJ}DOC.md#multi-factor-authentication` },
    { label: 'OWASP: Multifactor authentication', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html' },
  ],
  admins: [
    { label: 'Ligoj: Authorization', url: `${LIGOJ}DOC.md#authorization` },
    { label: 'OWASP: Authorization', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html' },
  ],
  'api-tokens': [
    { label: 'Ligoj: API tokens', url: `${LIGOJ}DOC.md#api-tokens` },
  ],
  'session-cookie': [
    { label: 'Ligoj: UI container properties', url: `${LIGOJ}DOC.md#ui-container-properties` },
    { label: 'Spring Boot: session cookie properties', url: 'https://docs.spring.io/spring-boot/appendix/application-properties/index.html#application-properties.server.server.servlet.session.cookie.secure' },
    { label: 'Jakarta Servlet: SessionCookieConfig', url: 'https://jakarta.ee/specifications/servlet/6.1/apidocs/jakarta.servlet/jakarta/servlet/SessionCookieConfig.html' },
    { label: 'Spring Security: SameSite attribute', url: 'https://docs.spring.io/spring-security/reference/features/exploits/csrf.html#csrf-protection-ssa' },
  ],
  'user-role-admin': [
    { label: 'Ligoj: URL access granted by RBAC', url: `${LIGOJ}DOC.md#url-access-granted-by-rbac` },
    { label: 'Ligoj: Authorization', url: `${LIGOJ}DOC.md#authorization` },
  ],
  'iam-provider': [
    { label: 'Ligoj: Rest mode', url: `${LIGOJ}DOC.md#rest-mode` },
    { label: 'plugin-iam-node', url: 'https://github.com/ligoj/plugin-iam-node/blob/master/README.md' },
  ],
  'admin-api-tokens': [
    { label: 'Ligoj: API tokens', url: `${LIGOJ}DOC.md#api-tokens` },
  ],
  'initial-token': [
    { label: 'Ligoj: Administrator user reinitialisation', url: `${LIGOJ}DOC.md#administrator-user-reinitialisation` },
    { label: 'Ligoj: API tokens', url: `${LIGOJ}DOC.md#api-tokens` },
  ],
  'mixed-permissions': [
    { label: 'Ligoj: Authorization', url: `${LIGOJ}DOC.md#authorization` },
  ],
  'max-sessions': [
    { label: 'Ligoj: Rest provider', url: `${LIGOJ}DOC.md#rest-provider` },
    { label: 'Spring Security: concurrent sessions', url: 'https://docs.spring.io/spring-security/reference/servlet/authentication/session-management.html#ns-concurrent-sessions' },
  ],
  'api-key-login': [
    { label: 'Ligoj: Login by API key', url: `${LIGOJ}DOC.md#login-by-api-key-bypass` },
    { label: 'OWASP: REST security', url: 'https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html' },
  ],
  'preauth-credentials': [
    { label: 'Ligoj: Pre-authenticated access', url: `${LIGOJ}DOC.md#pre-authenticated-access` },
    { label: 'Spring Security: pre-authentication', url: 'https://docs.spring.io/spring-security/reference/servlet/authentication/preauth.html' },
    { label: 'AWS: verify the claims signed by a load balancer', url: 'https://docs.aws.amazon.com/elasticloadbalancing/latest/application/listener-authenticate-users.html#user-claims-encoding' },
  ],
  'run-as-duration': [
    { label: 'Ligoj: Run-as', url: `${LIGOJ}DOC.md#run-as` },
  ],
  'master-default': [
    { label: 'Ligoj: Master password', url: `${LIGOJ}DOC.md#master-password` },
    { label: 'Bootstrap: master secret rotation', url: 'https://github.com/ligoj/bootstrap/blob/master/README.md#architecture' },
  ],
  'master-store': [
    { label: 'Ligoj: Master password', url: `${LIGOJ}DOC.md#master-password` },
    { label: 'Bootstrap: external secret manager', url: 'https://github.com/ligoj/bootstrap/blob/master/README.md#architecture' },
    { label: 'OWASP: Secrets management', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html' },
  ],
  'secured-values': [
    { label: 'Ligoj: Encryption', url: `${LIGOJ}DOC.md#encryption` },
    { label: 'Ligoj: External parameter values', url: `${LIGOJ}DOC.md#external-parameter-values` },
  ],
  'secret-not-secured': [
    { label: 'Ligoj: External parameter values', url: `${LIGOJ}DOC.md#external-parameter-values` },
    { label: 'Ligoj: Encryption', url: `${LIGOJ}DOC.md#encryption` },
  ],
  'weak-secrets': [
    { label: 'Ligoj: External parameter values', url: `${LIGOJ}DOC.md#external-parameter-values` },
    { label: 'OWASP: Secrets management', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html' },
  ],
  'secured-configuration': [
    { label: 'Ligoj: Configuration values', url: `${LIGOJ}DOC.md#configuration-values` },
    { label: 'Ligoj: Encryption', url: `${LIGOJ}DOC.md#encryption` },
  ],
  'database-password': [
    { label: 'Ligoj: Database creation', url: `${LIGOJ}DOC.md#database-creation` },
    { label: 'Ligoj: API container properties', url: `${LIGOJ}DOC.md#api-container-properties` },
  ],
  'actuator-values': [
    { label: 'Ligoj: Management endpoints', url: `${LIGOJ}DOC.md#management-endpoints` },
    { label: 'Spring Boot: sanitize sensitive values', url: 'https://docs.spring.io/spring-boot/reference/actuator/endpoints.html#actuator.endpoints.sanitization' },
  ],
  'debug-logging': [
    { label: 'Ligoj: Logs', url: `${LIGOJ}DOC.md#logs` },
    { label: 'OWASP: Logging', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html' },
    { label: 'Jetty: logging', url: 'https://jetty.org/docs/jetty/12.1/programming-guide/troubleshooting/logging.html' },
  ],
  'master-weak': [
    { label: 'Ligoj: Master password', url: `${LIGOJ}DOC.md#master-password` },
    { label: 'OWASP: Secrets management', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html' },
  ],
  'api-token-secret': [
    { label: 'Ligoj: API tokens', url: `${LIGOJ}DOC.md#api-tokens` },
  ],
  'actuator-heapdump': [
    { label: 'Ligoj: Management endpoints', url: `${LIGOJ}DOC.md#management-endpoints` },
    { label: 'Spring Boot: exposing endpoints', url: 'https://docs.spring.io/spring-boot/reference/actuator/endpoints.html#actuator.endpoints.exposing' },
  ],
  'browser-https': [
    { label: 'Ligoj: Integration with reverse proxy', url: `${LIGOJ}DOC.md#integration-with-reverse-proxy` },
    { label: 'Spring Boot: running behind a front-end proxy server', url: 'https://docs.spring.io/spring-boot/how-to/webserver.html#howto.webserver.use-behind-a-proxy-server' },
    { label: 'OWASP: Transport layer security', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html' },
  ],
  'ui-to-api': [
    { label: 'Ligoj: Endpoints', url: `${LIGOJ}DOC.md#endpoints` },
    { label: 'OWASP: Transport layer security', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html' },
  ],
  'api-to-database': [
    { label: 'Ligoj: API container properties', url: `${LIGOJ}DOC.md#api-container-properties` },
    { label: 'PostgreSQL JDBC: using SSL', url: 'https://jdbc.postgresql.org/documentation/ssl/' },
  ],
  'database-superuser': [
    { label: 'Ligoj: Database creation', url: `${LIGOJ}DOC.md#database-creation` },
    { label: 'PostgreSQL: role attributes', url: 'https://www.postgresql.org/docs/current/role-attributes.html' },
  ],
  'url-parameters': [
    { label: 'Ligoj: Trusted certificates', url: `${LIGOJ}DOC.md#trusted-certificates` },
    { label: 'OWASP: Transport layer security', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html' },
  ],
  'ssl-verify': [
    { label: 'Ligoj: Trusted certificates', url: `${LIGOJ}DOC.md#trusted-certificates` },
    { label: 'Java: JSSE reference guide', url: 'https://docs.oracle.com/en/java/javase/25/security/java-secure-socket-extension-jsse-reference-guide.html' },
  ],
  'api-exposure': [
    { label: 'Ligoj: Docker environment variables', url: `${LIGOJ}DOC.md#docker-environment-variables` },
    { label: 'Bootstrap: deployment security requirements', url: 'https://github.com/ligoj/bootstrap/blob/master/README.md#deployment-security-requirements' },
    { label: 'Jetty: connectors', url: 'https://jetty.org/docs/jetty/12.1/programming-guide/server/http.html#connector' },
    { label: 'Kubernetes: network policies', url: 'https://kubernetes.io/docs/concepts/services-networking/network-policies/' },
  ],
  'plugin-signatures': [
    { label: 'Ligoj: Plugin code signing', url: `${LIGOJ}DOC.md#plugin-code-signing` },
    { label: 'Java: jarsigner', url: 'https://docs.oracle.com/en/java/javase/25/docs/specs/man/jarsigner.html' },
  ],
  'signature-required': [
    { label: 'Ligoj: Plugin vendors truststore', url: `${LIGOJ}DOC.md#plugin-vendors-truststore` },
    { label: 'Ligoj: Plugin code signing', url: `${LIGOJ}DOC.md#plugin-code-signing` },
  ],
  'plugin-updates': [
    { label: 'Ligoj: Plugin installation', url: `${LIGOJ}DOC.md#plugin-installation` },
    { label: 'OWASP: Vulnerable dependency management', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Vulnerable_Dependency_Management_Cheat_Sheet.html' },
  ],
  'plugin-repository': [
    { label: 'Ligoj: API container properties', url: `${LIGOJ}DOC.md#api-container-properties` },
  ],
  'container-root': [
    { label: 'Docker: user of an image', url: 'https://docs.docker.com/build/building/best-practices/#user' },
    { label: 'Kubernetes: security context', url: 'https://kubernetes.io/docs/tasks/configure-pod-container/security-context/' },
  ],
  'spring-profile': [
    { label: 'Ligoj: Configuration values', url: `${LIGOJ}DOC.md#configuration-values` },
    { label: 'Spring Boot: profiles', url: 'https://docs.spring.io/spring-boot/reference/features/profiles.html' },
  ],
  'hook-path': [
    { label: 'Ligoj: Hook', url: `${LIGOJ}DOC.md#hook` },
    { label: 'Ligoj: Hook configuration', url: `${LIGOJ}DOC.md#hook-configuration` },
    { label: 'OWASP: OS command injection defense', url: 'https://cheatsheetseries.owasp.org/cheatsheets/OS_Command_Injection_Defense_Cheat_Sheet.html' },
  ],
  'cache-network': [
    { label: 'Ligoj: Cache', url: `${LIGOJ}DOC.md#cache` },
    { label: 'Hazelcast: network interfaces', url: 'https://docs.hazelcast.com/hazelcast/latest/clusters/network-configuration#interfaces' },
  ],
  'file-path': [
    { label: 'Ligoj: File', url: `${LIGOJ}DOC.md#file` },
    { label: 'Ligoj: File configuration', url: `${LIGOJ}DOC.md#file-configuration` },
  ],
}
