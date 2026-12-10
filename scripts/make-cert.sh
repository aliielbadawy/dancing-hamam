#!/bin/bash
# Creates the self-signed code signing certificate "Hamam Apps" ONCE.
# Signing every build with the same certificate means macOS keeps the
# music (Screen & System Audio Recording) permission across updates.
# (Same result as Keychain Access > Certificate Assistant > Create a Certificate,
#  Identity Type: Self Signed Root, Certificate Type: Code Signing.)
set -euo pipefail
NAME="${CERT_NAME:-Hamam Apps}"
KEYCHAIN="$HOME/Library/Keychains/login.keychain-db"

if security find-identity -v -p codesigning | grep -q "\"$NAME\""; then
  echo "Certificate \"$NAME\" already exists. Nothing to do."
  exit 0
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cat > "$TMP/cert.cnf" <<CNF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = $NAME
[ext]
basicConstraints = critical,CA:false
keyUsage = critical,digitalSignature
extendedKeyUsage = critical,codeSigning
CNF

# Use Apple's bundled LibreSSL: its .p12 files are readable by the macOS keychain.
/usr/bin/openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
  -keyout "$TMP/key.pem" -out "$TMP/cert.pem" -config "$TMP/cert.cnf"
/usr/bin/openssl pkcs12 -export -inkey "$TMP/key.pem" -in "$TMP/cert.pem" \
  -out "$TMP/cert.p12" -name "$NAME" -passout pass:hamam

security import "$TMP/cert.p12" -k "$KEYCHAIN" -P hamam -T /usr/bin/codesign
echo
echo "macOS will now ask for your login password to trust the certificate for code signing."
security add-trusted-cert -r trustRoot -p codeSign -k "$KEYCHAIN" "$TMP/cert.pem"
echo
security find-identity -v -p codesigning | grep "$NAME" && echo "Done: \"$NAME\" is ready."
