#!/bin/bash
# Roda a cada partida do Oracle (startdb.d), depois de o APP_USER existir; é idempotente.
# O DATA_PUMP_DIR do PDB já aponta para uma subpasta de /opt/oracle/admin/FREE/dpdump,
# que o compose monta no volume "backups". Aqui só liberamos o usuário do app.
sqlplus -s / as sysdba <<SQL
whenever sqlerror continue
alter session set container = FREEPDB1;
whenever sqlerror exit failure
grant read, write on directory DATA_PUMP_DIR to ${APP_USER};
exit
SQL
