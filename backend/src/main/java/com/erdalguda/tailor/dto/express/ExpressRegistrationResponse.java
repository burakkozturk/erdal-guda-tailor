package com.erdalguda.tailor.dto.express;

import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class ExpressRegistrationResponse {

    private Long customerId;
    private String customerFullName;
    private Long measurementSetId;
    private Long orderId;
    private String orderNumber;
    private Long productionJobId;
    private String productionJobNumber;
    private String productionStageName;
    private String message;
}
