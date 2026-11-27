FROM node:24-alpine

RUN apk add --no-cache openssh-server openssh-keygen +    && adduser -D -s /bin/sh corzteste +    && passwd -d corzteste +    && mkdir -p /run/sshd /etc/ssh/authorized_keys /sftp/corzteste/curriculos +    && chown corzteste:corzteste /sftp/corzteste/curriculos +    && printf '%s\n' 'Port 2222' 'HostKey /etc/ssh/ssh_host_ed25519_key' +       'AuthenticationMethods publickey' 'PasswordAuthentication no' +       'PermitRootLogin no' 'AuthorizedKeysFile /etc/ssh/authorized_keys/%u' +       'AllowUsers corzteste' 'Subsystem sftp internal-sftp' +       'ChrootDirectory /sftp/%u' 'ForceCommand internal-sftp' +       'DisableForwarding yes' > /etc/ssh/sshd_config

CMD ["/bin/sh", "-ec", "test -f /etc/ssh/ssh_host_ed25519_key || ssh-keygen -q -t ed25519 -N '' -f /etc/ssh/ssh_host_ed25519_key; test -f /tmp/corz_id || ssh-keygen -q -t ed25519 -N '' -f /tmp/corz_id; cp /tmp/corz_id.pub /etc/ssh/authorized_keys/corzteste; exec /usr/sbin/sshd -D -e"]
