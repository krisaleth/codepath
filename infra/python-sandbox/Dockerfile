FROM python:3.12-alpine
RUN apk add --no-cache nodejs g++ ruby lua5.4
COPY infra/python-sandbox/entry.py /opt/codepath/entry.py
USER 10001:10001
ENTRYPOINT ["python3", "-I", "-B", "-u", "/opt/codepath/entry.py"]
