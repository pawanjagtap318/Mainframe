       IDENTIFICATION DIVISION.
       PROGRAM-ID. CBKCUS01.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       EXEC SQL INCLUDE SQLCA END-EXEC.
       01  HV-CUST             PIC X(8).
       01  HV-NAME             PIC X(60).
       01  HV-PAN              PIC X(10).
       01  HV-CITY             PIC X(30).
       01  HV-PHONE            PIC X(10).
       01  HV-EMAIL             PIC X(40).
       01  HV-RESP              PIC X(3).
       LINKAGE SECTION.
       01  DFHCOMMAREA.
           05 CA-NAME           PIC X(60).
           05 CA-PAN            PIC X(10).
           05 CA-CITY           PIC X(30).
           05 CA-PHONE          PIC X(10).
           05 CA-EMAIL          PIC X(40).
           05 CA-CUST           PIC X(8).
           05 CA-RESP           PIC X(3).
       PROCEDURE DIVISION USING DFHCOMMAREA.
       A-MAIN.
           MOVE CA-NAME TO HV-NAME
           MOVE CA-PAN TO HV-PAN
           MOVE CA-CITY TO HV-CITY
           MOVE CA-PHONE TO HV-PHONE
           MOVE CA-EMAIL TO HV-EMAIL
           PERFORM B-VALIDATE
           PERFORM C-INSERT
           PERFORM D-REPLY
           EXEC CICS RETURN END-EXEC.
       B-VALIDATE.
           IF HV-NAME = SPACES OR HV-PAN = SPACES
               MOVE 'E07' TO HV-RESP
               PERFORM Z-REJECT
           END-IF
           IF HV-CITY = SPACES OR HV-PHONE = SPACES
               MOVE 'E07' TO HV-RESP
               PERFORM Z-REJECT
           END-IF
           IF HV-EMAIL = SPACES
               MOVE 'E07' TO HV-RESP
               PERFORM Z-REJECT
           END-IF.
       C-INSERT.
           EXEC SQL
             SELECT 'CUST' || DIGITS(DECIMAL(
                    NEXT VALUE FOR AETHR.CUSTOMER_SEQ, 4, 0))
               INTO :HV-CUST
               FROM SYSIBM.SYSDUMMY1
           END-EXEC
           IF SQLCODE NOT = 0
               MOVE 'E07' TO HV-RESP
               PERFORM Z-REJECT
           END-IF
           EXEC SQL
             INSERT INTO AETHR.CUSTOMER
               (CUST_ID, FULL_NAME, PAN_NO, CITY, PHONE,
                KYC_STATUS, OPEN_DATE, EMAIL)
             VALUES
               (:HV-CUST, :HV-NAME, :HV-PAN, :HV-CITY,
                :HV-PHONE, 'P', CURRENT DATE, :HV-EMAIL)
           END-EXEC
           IF SQLCODE NOT = 0
               MOVE 'E07' TO HV-RESP
               PERFORM Z-REJECT
           END-IF
           EXEC SQL COMMIT END-EXEC.
       D-REPLY.
           MOVE HV-CUST TO CA-CUST
           MOVE '00' TO CA-RESP.
       Z-REJECT.
           EXEC SQL ROLLBACK END-EXEC
           MOVE HV-RESP TO CA-RESP
           EXEC CICS RETURN END-EXEC.
