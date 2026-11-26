#!/usr/bin/env bash
# One-command deploy from Oracle Cloud Shell (the >_ icon in the Oracle console; oci CLI is ready there).
#
#   1. On your PC:   git archive --format=tar.gz -o stridewise.tar.gz HEAD
#   2. Cloud Shell:  gear menu > Upload > stridewise.tar.gz
#   3. Cloud Shell:  tar -xzf stridewise.tar.gz deploy/oracle/provision.sh
#                    ADMIN_EMAIL=you@club.org bash deploy/oracle/provision.sh
#
# It creates (or reuses, by name) a VCN with an internet gateway, a public subnet and a security list
# allowing 22/80/443, launches an Always Free VM (E2.1.Micro by default; SHAPE=VM.Standard.A1.Flex to try Arm),
# copies the archive over and runs setup.sh. Re-running it is safe: existing pieces are reused.
set -euo pipefail

ARCHIVE=${ARCHIVE:-stridewise.tar.gz}
SHAPE=${SHAPE:-VM.Standard.E2.1.Micro}
NAME=${NAME:-stridewise}
KEY=${KEY:-$HOME/.ssh/stridewise}
[ -f "$ARCHIVE" ] || { echo "Upload $ARCHIVE to Cloud Shell first (see the top of this script)."; exit 1; }
command -v oci >/dev/null || { echo "oci CLI not found. Run this in Oracle Cloud Shell."; exit 1; }

# Compartment: COMPARTMENT_ID, else the tenancy root (Cloud Shell exports OCI_TENANCY)
C=${COMPARTMENT_ID:-${OCI_TENANCY:-$(oci iam compartment list --all --compartment-id-in-subtree true --query 'data[0]."compartment-id"' --raw-output)}}
echo "Compartment: $C"

q() { oci "$@" --raw-output 2>/dev/null || true; }
find_id() { # $1 = oci list command words..., last arg = display name
  local name="${!#}"; set -- "${@:1:$(($#-1))}"
  q "$@" --compartment-id "$C" --all --query "data[?\"display-name\"=='$name' && \"lifecycle-state\"!='TERMINATED' && \"lifecycle-state\"!='TERMINATING'] | [0].id"
}

VCN=$(find_id network vcn list "$NAME-vcn")
if [ -z "$VCN" ] || [ "$VCN" = "null" ]; then
  echo "Creating VCN..."
  VCN=$(oci network vcn create --compartment-id "$C" --cidr-blocks '["10.0.0.0/16"]' --display-name "$NAME-vcn" \
    --dns-label swvcn --wait-for-state AVAILABLE --query 'data.id' --raw-output)
fi
echo "VCN: $VCN"

IGW=$(q network internet-gateway list --compartment-id "$C" --vcn-id "$VCN" --all --query "data[0].id")
if [ -z "$IGW" ] || [ "$IGW" = "null" ]; then
  echo "Creating internet gateway..."
  IGW=$(oci network internet-gateway create --compartment-id "$C" --vcn-id "$VCN" --is-enabled true \
    --display-name "$NAME-igw" --wait-for-state AVAILABLE --query 'data.id' --raw-output)
fi

RT=$(q network route-table list --compartment-id "$C" --vcn-id "$VCN" --all --query "data[?\"display-name\"=='$NAME-rt'] | [0].id")
if [ -z "$RT" ] || [ "$RT" = "null" ]; then
  echo "Creating route table..."
  RT=$(oci network route-table create --compartment-id "$C" --vcn-id "$VCN" --display-name "$NAME-rt" \
    --route-rules "[{\"destination\":\"0.0.0.0/0\",\"destinationType\":\"CIDR_BLOCK\",\"networkEntityId\":\"$IGW\"}]" \
    --wait-for-state AVAILABLE --query 'data.id' --raw-output)
fi

tcp() { printf '{"source":"0.0.0.0/0","protocol":"6","isStateless":false,"tcpOptions":{"destinationPortRange":{"min":%s,"max":%s}}}' "$1" "$1"; }
SL=$(q network security-list list --compartment-id "$C" --vcn-id "$VCN" --all --query "data[?\"display-name\"=='$NAME-sl'] | [0].id")
if [ -z "$SL" ] || [ "$SL" = "null" ]; then
  echo "Creating security list (22, 80, 443)..."
  SL=$(oci network security-list create --compartment-id "$C" --vcn-id "$VCN" --display-name "$NAME-sl" \
    --egress-security-rules '[{"destination":"0.0.0.0/0","protocol":"all","isStateless":false}]' \
    --ingress-security-rules "[$(tcp 22),$(tcp 80),$(tcp 443)]" \
    --wait-for-state AVAILABLE --query 'data.id' --raw-output)
fi

SUB=$(q network subnet list --compartment-id "$C" --vcn-id "$VCN" --all --query "data[?\"display-name\"=='$NAME-public'] | [0].id")
if [ -z "$SUB" ] || [ "$SUB" = "null" ]; then
  echo "Creating public subnet..."
  SUB=$(oci network subnet create --compartment-id "$C" --vcn-id "$VCN" --display-name "$NAME-public" \
    --cidr-block 10.0.0.0/24 --dns-label swpub --route-table-id "$RT" --security-list-ids "[\"$SL\"]" \
    --prohibit-public-ip-on-vnic false --wait-for-state AVAILABLE --query 'data.id' --raw-output)
fi
echo "Public subnet: $SUB"

[ -f "$KEY" ] || ssh-keygen -t ed25519 -N '' -f "$KEY" -C "$NAME" >/dev/null
echo "SSH key: $KEY (download it from Cloud Shell to keep access from your PC)"

INST=$(find_id compute instance list "$NAME-vm")
if [ -z "$INST" ] || [ "$INST" = "null" ]; then
  IMG=$(oci compute image list --compartment-id "$C" --operating-system "Canonical Ubuntu" --operating-system-version "24.04" \
    --shape "$SHAPE" --sort-by TIMECREATED --sort-order DESC --all --query 'data[0].id' --raw-output)
  [ -n "$IMG" ] && [ "$IMG" != "null" ] || { echo "No Ubuntu 24.04 image for $SHAPE in this region."; exit 1; }
  SHAPE_CFG=()
  [ "$SHAPE" = "VM.Standard.A1.Flex" ] && SHAPE_CFG=(--shape-config '{"ocpus":2,"memoryInGBs":12}')
  for AD in $(oci iam availability-domain list --compartment-id "$C" --query 'data[].name' --raw-output | tr -d '[]",' ); do
    echo "Launching $SHAPE in $AD..."
    if INST=$(oci compute instance launch --compartment-id "$C" --availability-domain "$AD" --shape "$SHAPE" "${SHAPE_CFG[@]}" \
        --image-id "$IMG" --subnet-id "$SUB" --assign-public-ip true --display-name "$NAME-vm" \
        --ssh-authorized-keys-file "$KEY.pub" --wait-for-state RUNNING --query 'data.id' --raw-output 2>/tmp/launch.err); then
      break
    fi
    echo "  not available here: $(grep -o '"message": "[^"]*' /tmp/launch.err | head -1 | cut -d'"' -f4)"
    INST=""
  done
  [ -n "$INST" ] || { echo "No capacity for $SHAPE right now. Try again later, or SHAPE=VM.Standard.A1.Flex."; exit 1; }
fi
echo "Instance: $INST"

IP=""
for _ in $(seq 1 30); do
  IP=$(q compute instance list-vnics --instance-id "$INST" --query 'data[0]."public-ip"')
  [ -n "$IP" ] && [ "$IP" != "null" ] && break
  sleep 5
done
[ -n "$IP" ] && [ "$IP" != "null" ] || { echo "The instance has no public IP. Check that subnet $SUB allows public IPs."; exit 1; }
echo "Public IP: $IP"

SSH=(ssh -i "$KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 "ubuntu@$IP")
echo "Waiting for SSH..."
for _ in $(seq 1 40); do "${SSH[@]}" true 2>/dev/null && break; sleep 6; done
scp -i "$KEY" -o StrictHostKeyChecking=accept-new "$ARCHIVE" "ubuntu@$IP:~/stridewise.tar.gz"
"${SSH[@]}" "mkdir -p ~/stridewise && tar -xzf ~/stridewise.tar.gz -C ~/stridewise && cd ~/stridewise && ADMIN_EMAIL='${ADMIN_EMAIL:-}' DOMAIN='${DOMAIN:-$IP.sslip.io}' bash deploy/oracle/setup.sh"

echo
echo "Done. Open https://${DOMAIN:-$IP.sslip.io}"
echo "SSH later:  ssh -i $KEY ubuntu@$IP"
